/**
 * Async operation helpers: promise handling, error handling, and cancellation.
 */

/** Error thrown when an async operation is cancelled. */
export class CancellationError extends Error {
  constructor(message = "Operation cancelled") {
    super(message);
    this.name = "CancellationError";
  }
}

/** Minimal cancellation token. */
export interface CancellationToken {
  readonly cancelled: boolean;
  /** Register a listener fired when the token is cancelled. */
  onCancel(listener: () => void): () => void;
}

/** Controller that owns a cancellation token. */
export class CancellationController {
  private _cancelled = false;
  private readonly listeners = new Set<() => void>();

  get token(): CancellationToken {
    return {
      cancelled: this._cancelled,
      onCancel: (listener: () => void) => {
        if (this._cancelled) {
          listener();
          return () => undefined;
        }
        this.listeners.add(listener);
        return () => {
          this.listeners.delete(listener);
        };
      },
    };
  }

  get cancelled(): boolean {
    return this._cancelled;
  }

  cancel(): void {
    if (this._cancelled) return;
    this._cancelled = true;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Listener failures must not prevent other listeners from running.
      }
    }
    this.listeners.clear();
  }
}

/** Options accepted by {@link runAsync}. */
export interface RunAsyncOptions<T> {
  /** Cancellation token checked before and during the operation. */
  token?: CancellationToken;
  /** Timeout in ms. Rejects with a timeout error when exceeded. */
  timeoutMs?: number;
  /** Number of retry attempts after the first failure. Default: 0. */
  retries?: number;
  /** Delay in ms between retries. Default: 0. */
  retryDelayMs?: number;
  /** Called with each error before a retry is attempted. */
  onError?: (error: unknown, attempt: number) => void;
  /** Fallback value returned when the operation fails after all retries. */
  fallback?: T;
}

function delay(ms: number, token?: CancellationToken): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve();
    }, ms);
    const unsubscribe = token
      ? token.onCancel(() => {
          clearTimeout(timer);
          reject(new CancellationError());
        })
      : () => undefined;
  });
}

/**
 * Runs an async operation with cancellation, timeout, retry, and error handling.
 */
export async function runAsync<T>(
  operation: (token?: CancellationToken) => Promise<T> | T,
  options: RunAsyncOptions<T> = {},
): Promise<T> {
  const { token, timeoutMs, retries = 0, retryDelayMs = 0, onError, fallback } = options;

  if (token?.cancelled) {
    throw new CancellationError();
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (token?.cancelled) {
      throw new CancellationError();
    }
    try {
      const result = await withCancellation(Promise.resolve(operation(token)), token, timeoutMs);
      return result;
    } catch (error) {
      lastError = error;
      if (error instanceof CancellationError) {
        throw error;
      }
      onError?.(error, attempt);
      if (attempt < retries) {
        await delay(retryDelayMs, token);
      }
    }
  }

  if (fallback !== undefined) {
    return fallback;
  }
  throw lastError;
}

/** Races a promise against cancellation and an optional timeout. */
export function withCancellation<T>(
  promise: Promise<T>,
  token?: CancellationToken,
  timeoutMs?: number,
): Promise<T> {
  if (!token && (!timeoutMs || timeoutMs <= 0)) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
      fn();
    };

    if (timeoutMs && timeoutMs > 0) {
      timer = setTimeout(() => {
        finish(() => reject(new Error(`Operation timed out after ${timeoutMs}ms`)));
      }, timeoutMs);
    }

    if (token) {
      unsubscribe = token.onCancel(() => {
        finish(() => reject(new CancellationError()));
      });
    }

    promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

/** Runs operations concurrently and settles all of them, never rejecting. */
export async function settleAll<T>(
  operations: Array<() => Promise<T> | T>,
): Promise<Array<{ status: "fulfilled"; value: T } | { status: "rejected"; reason: unknown }>> {
  const results = await Promise.allSettled(operations.map((op) => Promise.resolve().then(op)));
  return results.map((r) =>
    r.status === "fulfilled"
      ? { status: "fulfilled" as const, value: r.value }
      : { status: "rejected" as const, reason: r.reason },
  );
}

/** Runs operations with a bounded concurrency limit, preserving input order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R> | R,
): Promise<R[]> {
  const concurrency = Math.max(1, Math.floor(limit));
  const results = new Array<R>(items.length);
  let next = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index] as T, index);
    }
  });

  await Promise.all(runners);
  return results;
}
