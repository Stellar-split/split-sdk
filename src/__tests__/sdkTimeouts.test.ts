import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StellarSplitError, ValidationError } from "../errors";
import {
  DEFAULT_SDK_TIMEOUT_MS,
  SdkCancelledError,
  SdkTimeoutError,
  SdkTimeoutManager,
  isSdkCancelledError,
  isSdkTimeoutError,
} from "../sdkTimeouts";

type Outcome<T> = { status: "fulfilled"; value: T } | { status: "rejected"; error: unknown };

/** Attaches rejection handlers immediately so a later rejection never
 * surfaces as an unhandled rejection while timers are being advanced. */
function settle<T>(promise: Promise<T>): Promise<Outcome<T>> {
  return promise.then(
    (value) => ({ status: "fulfilled" as const, value }),
    (error: unknown) => ({ status: "rejected" as const, error })
  );
}

function never(): Promise<never> {
  return new Promise<never>(() => undefined);
}

describe("SdkTimeoutManager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves with the operation result and releases its timer and abort listener", async () => {
    const manager = new SdkTimeoutManager({ defaultTimeoutMs: 1000 });
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");

    const result = await manager.execute("getInvoice", async () => "inv-1", {
      signal: caller.signal,
    });

    expect(result).toBe("inv-1");
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("resolves timeouts from the most specific matching rule, then the default", async () => {
    const manager = new SdkTimeoutManager({
      defaultTimeoutMs: 50,
      rules: [
        { pattern: "payments.*", timeoutMs: 100 },
        { pattern: "payments.submit", timeoutMs: 500 },
        { pattern: "health", timeoutMs: 0 },
      ],
    });

    expect(manager.resolveTimeout("payments.submit")).toBe(500);
    expect(manager.resolveTimeout("payments.sign")).toBe(100);
    expect(manager.resolveTimeout("getInvoice")).toBe(50);
    expect(manager.resolveTimeout("health")).toBe(0);

    const result = manager.execute("health", () => "ok");
    expect(vi.getTimerCount()).toBe(0);
    await expect(result).resolves.toBe("ok");
  });

  it("rejects with SdkTimeoutError and aborts the operation once the timeout elapses", async () => {
    const manager = new SdkTimeoutManager({ defaultTimeoutMs: 200 });
    let operationSignal: AbortSignal | undefined;
    let resolveLate: (value: string) => void = () => undefined;
    const late = new Promise<string>((resolve) => {
      resolveLate = resolve;
    });

    const outcome = settle(
      manager.execute("submit", (signal) => {
        operationSignal = signal;
        return late;
      })
    );
    expect(manager.pendingCount).toBe(1);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(200);
    const result = await outcome;

    expect(result.status).toBe("rejected");
    if (result.status === "fulfilled") throw new Error("expected the operation to time out");
    const error = result.error;
    expect(error).toBeInstanceOf(SdkTimeoutError);
    expect(error).toBeInstanceOf(StellarSplitError);
    expect(isSdkTimeoutError(error)).toBe(true);
    expect(error).toMatchObject({
      code: "SDK_TIMEOUT",
      operation: "submit",
      timeoutMs: 200,
      elapsedMs: 200,
    });
    expect(operationSignal?.aborted).toBe(true);
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    // A late settlement from the abandoned operation must not leak state.
    resolveLate("too late");
    await vi.advanceTimersByTimeAsync(0);
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("lets a per-call timeout override the resolved rule and validates the override", async () => {
    const manager = new SdkTimeoutManager({
      rules: [{ pattern: "payments.*", timeoutMs: 500 }],
    });

    const outcome = settle(manager.execute("payments.sign", never, { timeoutMs: 20 }));
    await vi.advanceTimersByTimeAsync(20);
    expect(manager.pendingCount).toBe(0);
    const result = await outcome;
    expect(result.status).toBe("rejected");
    if (result.status === "fulfilled") throw new Error("expected the override to apply");
    expect(result.error).toMatchObject({ timeoutMs: 20 });

    await expect(
      manager.execute("payments.sign", () => "x", { timeoutMs: -1 })
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      manager.execute("payments.sign", () => "x", { timeoutMs: Number.NaN })
    ).rejects.toBeInstanceOf(ValidationError);
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels the operation when the caller aborts its signal", async () => {
    const manager = new SdkTimeoutManager({ defaultTimeoutMs: 1000 });
    const caller = new AbortController();
    let operationSignal: AbortSignal | undefined;

    const outcome = settle(
      manager.execute("sync", (signal) => {
        operationSignal = signal;
        return never();
      }, { signal: caller.signal })
    );
    expect(vi.getTimerCount()).toBe(1);

    caller.abort();
    const result = await outcome;

    expect(result.status).toBe("rejected");
    if (result.status === "fulfilled") throw new Error("expected the operation to be cancelled");
    const error = result.error;
    expect(error).toBeInstanceOf(SdkCancelledError);
    expect(isSdkCancelledError(error)).toBe(true);
    expect(error).toMatchObject({ code: "SDK_CANCELLED", operation: "sync", reason: "signal" });
    expect(operationSignal?.aborted).toBe(true);
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const fn = vi.fn(() => "never runs");
    const early = await settle(manager.execute("sync", fn, { signal: alreadyAborted.signal }));
    expect(early.status).toBe("rejected");
    expect(fn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates errors thrown by the operation unchanged", async () => {
    const manager = new SdkTimeoutManager({ defaultTimeoutMs: 1000 });
    const failure = new Error("rpc down");

    await expect(
      manager.execute("getInvoice", async () => {
        throw failure;
      })
    ).rejects.toBe(failure);
    await expect(
      manager.execute("getInvoice", () => {
        throw failure;
      })
    ).rejects.toBe(failure);
    await expect(manager.execute("getInvoice", () => Promise.reject("boom"))).rejects.toThrow(
      "boom"
    );
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("dispose() cancels in-flight operations and rejects further calls", async () => {
    const manager = new SdkTimeoutManager({ defaultTimeoutMs: 10_000 });
    let operationSignal: AbortSignal | undefined;

    const outcome = settle(
      manager.execute("poll", (signal) => {
        operationSignal = signal;
        return never();
      })
    );
    expect(manager.pendingCount).toBe(1);

    manager.dispose();
    expect(manager.pendingCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    const result = await outcome;
    expect(result.status).toBe("rejected");
    if (result.status === "fulfilled") throw new Error("expected disposal to cancel the operation");
    expect(result.error).toMatchObject({ reason: "disposed" });
    expect(operationSignal?.aborted).toBe(true);

    await expect(manager.execute("poll", () => "x")).rejects.toMatchObject({ reason: "disposed" });
    manager.dispose();
    expect(manager.pendingCount).toBe(0);
  });

  it("rejects invalid timeout configuration with ValidationError", () => {
    expect(() => new SdkTimeoutManager({ defaultTimeoutMs: -1 })).toThrow(ValidationError);
    expect(
      () => new SdkTimeoutManager({ defaultTimeoutMs: Number.POSITIVE_INFINITY })
    ).toThrow(ValidationError);
    expect(() => new SdkTimeoutManager({ rules: [{ pattern: "", timeoutMs: 10 }] })).toThrow(
      ValidationError
    );
    expect(() => new SdkTimeoutManager({ rules: [{ pattern: "pay", timeoutMs: -5 }] })).toThrow(
      ValidationError
    );
    expect(
      () => new SdkTimeoutManager({ rules: [{ pattern: "pay", timeoutMs: Number.NaN }] })
    ).toThrow(ValidationError);

    expect(new SdkTimeoutManager().resolveTimeout("anything")).toBe(DEFAULT_SDK_TIMEOUT_MS);
    expect(new SdkTimeoutManager({ defaultTimeoutMs: 0 }).resolveTimeout("anything")).toBe(0);
  });
});
