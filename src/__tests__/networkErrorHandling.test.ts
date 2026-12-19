import { afterEach, describe, expect, it } from "vitest";
import { SdkErrorCode } from "../errors.js";
import { executeWithRecovery, getRecoveryStrategy, getRecoveryStats, resetRecoveryStats } from "../errorRecovery.js";

describe("network error recovery", () => {
  afterEach(() => resetRecoveryStats());

  it("classifies network timeouts as retryable", () => {
    expect(getRecoveryStrategy(SdkErrorCode.NETWORK_TIMEOUT)).toMatchObject({ action: "retry_with_backoff", retryable: true });
  });

  it("classifies network failures for fallback handling", () => {
    expect(getRecoveryStrategy(SdkErrorCode.NETWORK_ERROR)).toMatchObject({ action: "use_fallback", retryable: true });
  });

  it("marks invalid input as terminal without retry", () => {
    expect(getRecoveryStrategy(SdkErrorCode.INVALID_INPUT)).toMatchObject({ action: "correct_input", retryable: false });
  });

  it("returns the operation result when the first attempt succeeds", async () => {
    await expect(executeWithRecovery(async () => "ok", { sleep: async () => undefined })).resolves.toBe("ok");
  });

  it("retries a retryable network error and recovers", async () => {
    let attempts = 0;
    const delays: number[] = [];
    const result = await executeWithRecovery(async () => {
      attempts++;
      if (attempts === 1) throw Object.assign(new Error("timeout"), { code: SdkErrorCode.NETWORK_TIMEOUT });
      return "recovered";
    }, { code: SdkErrorCode.NETWORK_TIMEOUT, sleep: async (ms) => { delays.push(ms); } });
    expect(result).toBe("recovered");
    expect(attempts).toBe(2);
    expect(delays).toHaveLength(1);
  });

  it("does not retry a non-retryable input failure", async () => {
    let attempts = 0;
    const error = Object.assign(new Error("bad input"), { code: SdkErrorCode.INVALID_INPUT });
    await expect(executeWithRecovery(async () => { attempts++; throw error; }, { code: SdkErrorCode.INVALID_INPUT, sleep: async () => undefined })).rejects.toBe(error);
    expect(attempts).toBe(1);
  });

  it("stops after the strategy attempt limit", async () => {
    let attempts = 0;
    await expect(executeWithRecovery(async () => {
      attempts++;
      throw Object.assign(new Error("offline"), { code: SdkErrorCode.NETWORK_TIMEOUT });
    }, { code: SdkErrorCode.NETWORK_TIMEOUT, sleep: async () => undefined })).rejects.toThrow("offline");
    expect(attempts).toBe(getRecoveryStrategy(SdkErrorCode.NETWORK_TIMEOUT).maxAttempts);
  });

  it("records recovery attempts and successes", async () => {
    let attempts = 0;
    await executeWithRecovery(async () => {
      attempts++;
      if (attempts === 1) throw Object.assign(new Error("timeout"), { code: SdkErrorCode.NETWORK_TIMEOUT });
      return true;
    }, { code: SdkErrorCode.NETWORK_TIMEOUT, sleep: async () => undefined });
    expect(getRecoveryStats()).toMatchObject({ attempts: 2, successes: 1 });
  });
});
