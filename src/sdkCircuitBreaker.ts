export type SdkCircuitState = 'closed' | 'open' | 'half-open';

export type SdkCircuitNotificationType =
  | 'state_change'
  | 'failure_recorded'
  | 'call_rejected'
  | 'recovery_succeeded';

export interface SdkCircuitNotification {
  type: SdkCircuitNotificationType;
  key: string;
  state: SdkCircuitState;
  previousState?: SdkCircuitState;
  consecutiveFailures: number;
  retryAfterMs: number;
  timestamp: number;
  error?: unknown;
}

export type SdkCircuitListener = (event: SdkCircuitNotification) => void;

export interface SdkCircuitBreakerOptions {
  /** Consecutive failures required to open the circuit. Defaults to 5. */
  failureThreshold?: number;
  /** Cooldown in milliseconds before probing recovery in half-open state. Defaults to 30000. */
  recoveryTimeoutMs?: number;
  /** Consecutive successful probes in half-open required to close the circuit. Defaults to 1. */
  halfOpenSuccessThreshold?: number;
  /** Optional window in milliseconds after which prior consecutive failures expire. */
  failureWindowMs?: number;
  /** Predicate deciding whether an error counts toward tripping the circuit. */
  shouldTrip?: (error: unknown) => boolean;
  /** Optional initial notification subscriber. */
  onNotify?: SdkCircuitListener;
  /** Clock override for deterministic tests. Defaults to `Date.now`. */
  now?: () => number;
}

export interface SdkCircuitStats {
  state: SdkCircuitState;
  consecutiveFailures: number;
  totalFailures: number;
  totalSuccesses: number;
  rejectedCalls: number;
  halfOpenSuccesses: number;
  lastFailureAt: number | null;
  openedAt: number | null;
  retryAfterMs: number;
}

export class SdkCircuitOpenError extends Error {
  public readonly key: string;
  public readonly retryAfterMs: number;

  constructor(key: string, retryAfterMs: number) {
    super(`circuit breaker '${key}' is open; retry after ${retryAfterMs}ms`);
    this.name = 'SdkCircuitOpenError';
    this.key = key;
    this.retryAfterMs = retryAfterMs;
  }
}

interface CircuitBucket {
  state: SdkCircuitState;
  consecutiveFailures: number;
  totalFailures: number;
  totalSuccesses: number;
  rejectedCalls: number;
  halfOpenSuccesses: number;
  lastFailureAt: number | null;
  openedAt: number | null;
  probeInFlight: boolean;
}

export class SdkCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly recoveryTimeoutMs: number;
  private readonly halfOpenSuccessThreshold: number;
  private readonly failureWindowMs: number | undefined;
  private readonly shouldTrip: (error: unknown) => boolean;
  private readonly now: () => number;
  private readonly buckets = new Map<string, CircuitBucket>();
  private readonly listeners = new Set<SdkCircuitListener>();

  constructor(options: SdkCircuitBreakerOptions = {}) {
    const failureThreshold = options.failureThreshold ?? 5;
    const recoveryTimeoutMs = options.recoveryTimeoutMs ?? 30_000;
    const halfOpenSuccessThreshold = options.halfOpenSuccessThreshold ?? 1;

    if (!Number.isInteger(failureThreshold) || failureThreshold <= 0) {
      throw new Error('SdkCircuitBreaker: failureThreshold must be a positive integer');
    }
    if (recoveryTimeoutMs <= 0) {
      throw new Error('SdkCircuitBreaker: recoveryTimeoutMs must be positive');
    }
    if (!Number.isInteger(halfOpenSuccessThreshold) || halfOpenSuccessThreshold <= 0) {
      throw new Error('SdkCircuitBreaker: halfOpenSuccessThreshold must be a positive integer');
    }
    if (options.failureWindowMs !== undefined && options.failureWindowMs <= 0) {
      throw new Error('SdkCircuitBreaker: failureWindowMs must be positive');
    }

    this.failureThreshold = failureThreshold;
    this.recoveryTimeoutMs = recoveryTimeoutMs;
    this.halfOpenSuccessThreshold = halfOpenSuccessThreshold;
    this.failureWindowMs = options.failureWindowMs;
    this.shouldTrip = options.shouldTrip ?? (() => true);
    this.now = options.now ?? Date.now;
    if (options.onNotify) {
      this.listeners.add(options.onNotify);
    }
  }

  private bucket(key: string): CircuitBucket {
    let existing = this.buckets.get(key);
    if (!existing) {
      existing = {
        state: 'closed',
        consecutiveFailures: 0,
        totalFailures: 0,
        totalSuccesses: 0,
        rejectedCalls: 0,
        halfOpenSuccesses: 0,
        lastFailureAt: null,
        openedAt: null,
        probeInFlight: false,
      };
      this.buckets.set(key, existing);
    }
    return existing;
  }

  private computeRetryAfterMs(b: CircuitBucket, timestamp: number): number {
    if (b.state !== 'open' || b.openedAt === null) return 0;
    return Math.max(0, this.recoveryTimeoutMs - (timestamp - b.openedAt));
  }

  private notify(event: SdkCircuitNotification): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate notification subscriber errors so circuit execution is unaffected.
      }
    }
  }

  private transition(key: string, b: CircuitBucket, next: SdkCircuitState, timestamp: number, error?: unknown): void {
    const prev = b.state;
    if (prev === next) return;
    b.state = next;
    this.notify({
      type: 'state_change',
      key,
      state: next,
      previousState: prev,
      consecutiveFailures: b.consecutiveFailures,
      retryAfterMs: this.computeRetryAfterMs(b, timestamp),
      timestamp,
      error,
    });
  }

  private evaluateCooldown(key: string, b: CircuitBucket, timestamp: number): void {
    if (b.state === 'open' && b.openedAt !== null && timestamp - b.openedAt >= this.recoveryTimeoutMs) {
      b.halfOpenSuccesses = 0;
      b.probeInFlight = false;
      this.transition(key, b, 'half-open', timestamp);
    }
  }

  subscribe(listener: SdkCircuitListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(key = 'default'): SdkCircuitState {
    const b = this.bucket(key);
    this.evaluateCooldown(key, b, this.now());
    return b.state;
  }

  canExecute(key = 'default'): boolean {
    const b = this.bucket(key);
    this.evaluateCooldown(key, b, this.now());
    if (b.state === 'closed') return true;
    if (b.state === 'half-open') return !b.probeInFlight;
    return false;
  }

  getStats(key = 'default'): SdkCircuitStats {
    const now = this.now();
    const b = this.bucket(key);
    this.evaluateCooldown(key, b, now);
    return {
      state: b.state,
      consecutiveFailures: b.consecutiveFailures,
      totalFailures: b.totalFailures,
      totalSuccesses: b.totalSuccesses,
      rejectedCalls: b.rejectedCalls,
      halfOpenSuccesses: b.halfOpenSuccesses,
      lastFailureAt: b.lastFailureAt,
      openedAt: b.openedAt,
      retryAfterMs: this.computeRetryAfterMs(b, now),
    };
  }

  recordSuccess(key = 'default'): void {
    const now = this.now();
    const b = this.bucket(key);
    this.evaluateCooldown(key, b, now);
    b.totalSuccesses += 1;

    if (b.state === 'half-open') {
      b.probeInFlight = false;
      b.halfOpenSuccesses += 1;
      if (b.halfOpenSuccesses >= this.halfOpenSuccessThreshold) {
        b.consecutiveFailures = 0;
        b.openedAt = null;
        b.halfOpenSuccesses = 0;
        this.transition(key, b, 'closed', now);
        this.notify({
          type: 'recovery_succeeded',
          key,
          state: b.state,
          consecutiveFailures: 0,
          retryAfterMs: 0,
          timestamp: now,
        });
      }
      return;
    }

    if (b.state === 'closed') {
      b.consecutiveFailures = 0;
    }
  }

  recordFailure(error?: unknown, key = 'default'): void {
    if (!this.shouldTrip(error)) return;

    const now = this.now();
    const b = this.bucket(key);
    this.evaluateCooldown(key, b, now);

    if (
      b.state === 'closed' &&
      this.failureWindowMs !== undefined &&
      b.lastFailureAt !== null &&
      now - b.lastFailureAt > this.failureWindowMs
    ) {
      b.consecutiveFailures = 0;
    }

    b.totalFailures += 1;
    b.consecutiveFailures += 1;
    b.lastFailureAt = now;

    this.notify({
      type: 'failure_recorded',
      key,
      state: b.state,
      consecutiveFailures: b.consecutiveFailures,
      retryAfterMs: this.computeRetryAfterMs(b, now),
      timestamp: now,
      error,
    });

    if (b.state === 'half-open') {
      b.probeInFlight = false;
      b.halfOpenSuccesses = 0;
      b.openedAt = now;
      this.transition(key, b, 'open', now, error);
      return;
    }

    if (b.state === 'closed' && b.consecutiveFailures >= this.failureThreshold) {
      b.openedAt = now;
      this.transition(key, b, 'open', now, error);
    }
  }

  private guardCall(key: string): CircuitBucket {
    const now = this.now();
    const b = this.bucket(key);
    this.evaluateCooldown(key, b, now);

    if (b.state === 'open' || (b.state === 'half-open' && b.probeInFlight)) {
      b.rejectedCalls += 1;
      const retryAfterMs = b.state === 'open' ? this.computeRetryAfterMs(b, now) : this.recoveryTimeoutMs;
      this.notify({
        type: 'call_rejected',
        key,
        state: b.state,
        consecutiveFailures: b.consecutiveFailures,
        retryAfterMs,
        timestamp: now,
      });
      throw new SdkCircuitOpenError(key, retryAfterMs);
    }

    if (b.state === 'half-open') {
      b.probeInFlight = true;
    }
    return b;
  }

  async execute<T>(fn: () => T | Promise<T>, key = 'default'): Promise<T> {
    this.guardCall(key);
    try {
      const result = await fn();
      this.recordSuccess(key);
      return result;
    } catch (error) {
      this.bucket(key).probeInFlight = false;
      this.recordFailure(error, key);
      throw error;
    }
  }

  executeSync<T>(fn: () => T, key = 'default'): T {
    this.guardCall(key);
    try {
      const result = fn();
      this.recordSuccess(key);
      return result;
    } catch (error) {
      this.bucket(key).probeInFlight = false;
      this.recordFailure(error, key);
      throw error;
    }
  }

  reset(key?: string): void {
    const now = this.now();
    const keys = key !== undefined ? [key] : Array.from(this.buckets.keys());
    for (const k of keys) {
      const b = this.buckets.get(k);
      if (!b) continue;
      b.consecutiveFailures = 0;
      b.halfOpenSuccesses = 0;
      b.openedAt = null;
      b.probeInFlight = false;
      this.transition(k, b, 'closed', now);
    }
  }
}
