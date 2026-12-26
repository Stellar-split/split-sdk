/**
 * SDK-level timeout management: declarative timeout rules, AbortSignal-based
 * cancellation, deterministic cleanup of timers and listeners, and typed
 * errors that extend {@link StellarSplitError}.
 */

import { StellarSplitError, ValidationError } from "./errors.js";

/** Timeout applied when neither a rule nor a per-call override matches. */
export const DEFAULT_SDK_TIMEOUT_MS = 30_000;

/** A timeout rule. `pattern` is matched against operation names, where `*`
 * matches any sequence of characters (e.g. `"payments.*"`). */
export interface SdkTimeoutRule {
  readonly pattern: string;
  /** Milliseconds before the operation is aborted. `0` disables the timeout. */
  readonly timeoutMs: number;
}

/** Constructor options for {@link SdkTimeoutManager}. */
export interface SdkTimeoutOptions {
  /** Timeout used when no rule matches. Defaults to
   * {@link DEFAULT_SDK_TIMEOUT_MS}; `0` disables the timeout. */
  readonly defaultTimeoutMs?: number;
  /** When several rules match an operation, the one with the most literal
   * (non-wildcard) characters wins; ties keep declaration order. */
  readonly rules?: readonly SdkTimeoutRule[];
}

/** Per-call options for {@link SdkTimeoutManager.execute}. */
export interface SdkExecuteOptions {
  /** Caller-owned signal; aborting it cancels the operation. */
  readonly signal?: AbortSignal;
  /** Overrides the timeout resolved from the rules for this call. */
  readonly timeoutMs?: number;
}

/** Why an {@link SdkCancelledError} was raised. */
export type SdkCancelReason = "signal" | "disposed";

/** Thrown when an operation exceeds its resolved timeout. */
export class SdkTimeoutError extends StellarSplitError {
  readonly operation: string;
  readonly timeoutMs: number;
  /** Wall-clock time the operation ran before being aborted, in ms. */
  readonly elapsedMs: number;

  constructor(operation: string, timeoutMs: number, elapsedMs: number) {
    super(`SDK operation "${operation}" timed out after ${timeoutMs}ms`, "SDK_TIMEOUT", {
      operation,
      timeoutMs,
      elapsedMs,
    });
    this.name = "SdkTimeoutError";
    this.operation = operation;
    this.timeoutMs = timeoutMs;
    this.elapsedMs = elapsedMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an operation is cancelled before it settles. */
export class SdkCancelledError extends StellarSplitError {
  readonly operation: string;
  readonly reason: SdkCancelReason;

  constructor(operation: string, reason: SdkCancelReason) {
    const detail = reason === "signal" ? "by the caller" : "because the timeout manager was disposed";
    super(`SDK operation "${operation}" was cancelled ${detail}`, "SDK_CANCELLED", {
      operation,
      reason,
    });
    this.name = "SdkCancelledError";
    this.operation = operation;
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isSdkTimeoutError(error: unknown): error is SdkTimeoutError {
  return error instanceof SdkTimeoutError;
}

export function isSdkCancelledError(error: unknown): error is SdkCancelledError {
  return error instanceof SdkCancelledError;
}

interface CompiledRule {
  readonly regex: RegExp;
  readonly timeoutMs: number;
  readonly specificity: number;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertTimeoutMs(timeoutMs: number, label: string): void {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new ValidationError(
      `SdkTimeoutManager: ${label} must be a finite number of milliseconds >= 0`,
      { [label]: timeoutMs },
      "SDK_TIMEOUT_CONFIG"
    );
  }
}

function compileRule(rule: SdkTimeoutRule, index: number): CompiledRule {
  if (typeof rule.pattern !== "string" || rule.pattern.length === 0) {
    throw new ValidationError(
      `SdkTimeoutManager: rules[${index}].pattern must be a non-empty string`,
      { index },
      "SDK_TIMEOUT_CONFIG"
    );
  }
  assertTimeoutMs(rule.timeoutMs, `rules[${index}].timeoutMs`);

  const segments = rule.pattern.split("*").map(escapeRegExp);
  return {
    regex: new RegExp(`^${segments.join(".*")}$`),
    timeoutMs: rule.timeoutMs,
    specificity: rule.pattern.replace(/\*/g, "").length,
  };
}

/**
 * Enforces timeout rules around async operations.
 *
 * Each call to {@link execute} runs the operation under an `AbortController`
 * that is aborted when the resolved timeout elapses or when the caller's
 * signal fires. Timers and abort listeners are released as soon as the
 * operation settles, and {@link dispose} cancels everything still in flight.
 */
export class SdkTimeoutManager {
  private readonly rules: readonly CompiledRule[];
  private readonly defaultTimeoutMs: number;
  private readonly pending = new Set<() => void>();
  private disposed = false;

  constructor(options: SdkTimeoutOptions = {}) {
    const defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_SDK_TIMEOUT_MS;
    assertTimeoutMs(defaultTimeoutMs, "defaultTimeoutMs");
    this.defaultTimeoutMs = defaultTimeoutMs;

    const rules = options.rules ?? [];
    this.rules = rules
      .map(compileRule)
      .sort((a, b) => b.specificity - a.specificity);
  }

  /** Effective timeout for `operation` in ms; `0` means no timeout. */
  resolveTimeout(operation: string): number {
    for (const rule of this.rules) {
      if (rule.regex.test(operation)) {
        return rule.timeoutMs;
      }
    }
    return this.defaultTimeoutMs;
  }

  /** Number of operations currently running under this manager. */
  get pendingCount(): number {
    return this.pending.size;
  }

  /** Cancels every in-flight operation with reason `"disposed"` and rejects
   * any further {@link execute} calls. Safe to call more than once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const cancel of [...this.pending]) {
      cancel();
    }
  }

  /**
   * Runs `fn` with an `AbortSignal` that aborts when the timeout elapses
   * (per-call `timeoutMs`, else the matching rule, else the default) or when
   * `options.signal` aborts. Errors thrown by `fn` are propagated unchanged.
   */
  async execute<T>(
    operation: string,
    fn: (signal: AbortSignal) => Promise<T> | T,
    options: SdkExecuteOptions = {}
  ): Promise<T> {
    if (this.disposed) {
      throw new SdkCancelledError(operation, "disposed");
    }
    const override = options.timeoutMs;
    if (override !== undefined) {
      assertTimeoutMs(override, "options.timeoutMs");
    }
    const timeoutMs = override ?? this.resolveTimeout(operation);
    const external = options.signal;
    if (external?.aborted) {
      throw new SdkCancelledError(operation, "signal");
    }

    const pending = this.pending;
    return new Promise<T>((resolve, reject) => {
      const controller = new AbortController();
      const startedAt = Date.now();
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onAbort: (() => void) | undefined;

      function cleanup(): void {
        if (timer !== undefined) clearTimeout(timer);
        if (external && onAbort) external.removeEventListener("abort", onAbort);
        pending.delete(cancel);
      }

      function fail(error: Error): void {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      }

      function cancel(): void {
        const error = new SdkCancelledError(operation, "disposed");
        controller.abort(error);
        fail(error);
      }

      pending.add(cancel);

      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const error = new SdkTimeoutError(operation, timeoutMs, Date.now() - startedAt);
          controller.abort(error);
          fail(error);
        }, timeoutMs);
      }

      if (external) {
        onAbort = () => {
          const error = new SdkCancelledError(operation, "signal");
          controller.abort(error);
          fail(error);
        };
        external.addEventListener("abort", onAbort, { once: true });
      }

      Promise.resolve()
        .then(() => fn(controller.signal))
        .then(
          (value) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(value);
          },
          (error: unknown) => {
            fail(error instanceof Error ? error : new Error(String(error)));
          }
        );
    });
  }
}
