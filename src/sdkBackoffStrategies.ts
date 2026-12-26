/** A backoff strategy maps a 1-based attempt number to a delay in milliseconds. */
export type BackoffStrategy = (attempt: number) => number;

export interface BackoffOptions {
  /** Base delay in milliseconds for the first retry. */
  baseDelayMs: number;
  /** Upper bound for any computed delay. Defaults to 30000. */
  maxDelayMs?: number;
  /** Growth multiplier per attempt for exponential backoff. Defaults to 2. */
  factor?: number;
  /** Jitter fraction in [0, 1]; spreads each delay symmetrically by up to this fraction. */
  jitter?: number;
  /** Random source override, for deterministic tests. Defaults to `Math.random`. */
  random?: () => number;
}

export interface CustomBackoffOptions {
  /** Upper bound applied to the custom strategy's result. Defaults to 30000. */
  maxDelayMs?: number;
}

const DEFAULT_MAX_DELAY_MS = 30000;

function validateOptions(options: BackoffOptions): void {
  if (!Number.isFinite(options.baseDelayMs) || options.baseDelayMs <= 0) {
    throw new Error('sdkBackoffStrategies: baseDelayMs must be a positive finite number');
  }
  if (
    options.maxDelayMs !== undefined &&
    (!Number.isFinite(options.maxDelayMs) || options.maxDelayMs <= 0)
  ) {
    throw new Error('sdkBackoffStrategies: maxDelayMs must be a positive finite number');
  }
  if (options.factor !== undefined && (!Number.isFinite(options.factor) || options.factor < 1)) {
    throw new Error('sdkBackoffStrategies: factor must be a finite number >= 1');
  }
  if (
    options.jitter !== undefined &&
    (!Number.isFinite(options.jitter) || options.jitter < 0 || options.jitter > 1)
  ) {
    throw new Error('sdkBackoffStrategies: jitter must be a number in [0, 1]');
  }
}

/** Non-finite or sub-1 attempts are treated as the first attempt. */
function normalizeAttempt(attempt: number): number {
  return Number.isFinite(attempt) ? Math.max(1, attempt) : 1;
}

/** Caps the raw delay, applies symmetric jitter, then clamps to [0, maxDelayMs]. */
function applyBounds(
  delayMs: number,
  maxDelayMs: number,
  jitter: number,
  random: () => number
): number {
  let delay = Math.min(delayMs, maxDelayMs);
  if (jitter > 0) {
    const spread = delay * jitter;
    delay = delay - spread + random() * spread * 2;
  }
  return Math.min(Math.max(0, delay), maxDelayMs);
}

/**
 * Exponential backoff: the delay grows as `baseDelayMs * factor ** (attempt - 1)`,
 * capped at `maxDelayMs`. The cap is applied before jitter so even very large
 * attempt numbers yield a finite, bounded delay in constant time.
 */
export function exponentialBackoff(options: BackoffOptions): BackoffStrategy {
  validateOptions(options);
  const { baseDelayMs, factor = 2, jitter = 0 } = options;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const random = options.random ?? Math.random;
  return (attempt: number): number =>
    applyBounds(
      baseDelayMs * factor ** (normalizeAttempt(attempt) - 1),
      maxDelayMs,
      jitter,
      random
    );
}

/**
 * Linear backoff: the delay grows as `baseDelayMs * attempt`, capped at
 * `maxDelayMs`, with optional jitter.
 */
export function linearBackoff(options: BackoffOptions): BackoffStrategy {
  validateOptions(options);
  const { baseDelayMs, jitter = 0 } = options;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const random = options.random ?? Math.random;
  return (attempt: number): number =>
    applyBounds(baseDelayMs * normalizeAttempt(attempt), maxDelayMs, jitter, random);
}

/**
 * Constant backoff: every attempt waits `baseDelayMs` (capped at `maxDelayMs`),
 * with optional jitter.
 */
export function constantBackoff(options: BackoffOptions): BackoffStrategy {
  validateOptions(options);
  const { baseDelayMs, jitter = 0 } = options;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const random = options.random ?? Math.random;
  return (): number => applyBounds(baseDelayMs, maxDelayMs, jitter, random);
}

/**
 * Wraps a user-supplied strategy so its result is always clamped to
 * [0, `maxDelayMs`]. Throws if `strategy` is not a function or returns a
 * non-finite delay.
 */
export function customBackoff(
  strategy: BackoffStrategy,
  options: CustomBackoffOptions = {}
): BackoffStrategy {
  if (typeof strategy !== 'function') {
    throw new Error('sdkBackoffStrategies: strategy must be a function');
  }
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  if (!Number.isFinite(maxDelayMs) || maxDelayMs <= 0) {
    throw new Error('sdkBackoffStrategies: maxDelayMs must be a positive finite number');
  }
  return (attempt: number): number => {
    const delay = strategy(normalizeAttempt(attempt));
    if (!Number.isFinite(delay)) {
      throw new Error('sdkBackoffStrategies: custom strategy returned a non-finite delay');
    }
    return Math.min(Math.max(0, delay), maxDelayMs);
  };
}