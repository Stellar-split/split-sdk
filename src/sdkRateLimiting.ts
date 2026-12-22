export interface RateLimiterOptions {
  /** Maximum number of calls allowed per window. */
  maxCalls: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Clock override, for deterministic tests. Defaults to `Date.now`. */
  now?: () => number;
}

/** Thrown by {@link SdkRateLimiter.throttle} when the limit is already
 * exhausted for the current window. */
export class RateLimitExceededError extends Error {
  constructor(public readonly retryAfterMs: number) {
    super(`rate limit exceeded; retry after ${retryAfterMs}ms`);
    this.name = 'RateLimitExceededError';
  }
}

/**
 * A fixed-window rate limiter keyed by an arbitrary string — one window
 * tracked per key, so e.g. one SDK client instance can rate-limit several
 * independent endpoints at once.
 */
export class SdkRateLimiter {
  private readonly maxCalls: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly windows = new Map<string, { windowStart: number; count: number }>();

  constructor(options: RateLimiterOptions) {
    if (options.maxCalls <= 0) {
      throw new Error('SdkRateLimiter: maxCalls must be positive');
    }
    if (options.windowMs <= 0) {
      throw new Error('SdkRateLimiter: windowMs must be positive');
    }
    this.maxCalls = options.maxCalls;
    this.windowMs = options.windowMs;
    this.now = options.now ?? Date.now;
  }

  private currentWindow(key: string): { windowStart: number; count: number } {
    const now = this.now();
    const existing = this.windows.get(key);
    if (!existing || now - existing.windowStart >= this.windowMs) {
      const fresh = { windowStart: now, count: 0 };
      this.windows.set(key, fresh);
      return fresh;
    }
    return existing;
  }

  /** Attempts to consume one call for `key`. Returns `true` and records
   * the call if under the limit, `false` (without recording) otherwise. */
  tryAcquire(key: string): boolean {
    const window = this.currentWindow(key);
    if (window.count >= this.maxCalls) {
      return false;
    }
    window.count += 1;
    return true;
  }

  /** Remaining calls allowed for `key` in the current window. */
  remaining(key: string): number {
    const window = this.currentWindow(key);
    return Math.max(0, this.maxCalls - window.count);
  }

  /** Milliseconds until `key`'s current window resets. */
  resetInMs(key: string): number {
    const window = this.currentWindow(key);
    return Math.max(0, this.windowMs - (this.now() - window.windowStart));
  }

  /** Runs `fn` if under the limit for `key`, otherwise throws
   * {@link RateLimitExceededError}. */
  throttle<T>(key: string, fn: () => T): T {
    if (!this.tryAcquire(key)) {
      throw new RateLimitExceededError(this.resetInMs(key));
    }
    return fn();
  }

  /** Clears tracked state for `key`, or for every key if omitted. */
  reset(key?: string): void {
    if (key === undefined) {
      this.windows.clear();
    } else {
      this.windows.delete(key);
    }
  }
}
