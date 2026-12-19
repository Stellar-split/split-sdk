import { afterEach, describe, expect, it, vi } from "vitest";
import { Horizon } from "@stellar/stellar-sdk";
import { estimateFee, estimateFeeForAmount } from "../feeEstimator.js";
import { clearFeeSurgeCache, detectFeeSurge, resetFeeSurgeWindow } from "../feeSurgeDetector.js";

const horizonUrl = "https://horizon-testnet.stellar.org";
const stats = (p10: number, p50: number, p95: number) => ({
  feeCharged: { p10: String(p10), p50: String(p50), p95: String(p95) },
});

describe("fee calculation and management", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearFeeSurgeCache();
    resetFeeSurgeWindow();
  });

  it("estimates proportional and base fees with explicit rounding behavior", () => {
    expect(estimateFeeForAmount(10_001n, { feeBps: 100, baseFee: 100n })).toBe(201n);
    expect(estimateFeeForAmount(10_001n, { feeBps: 100, baseFee: 100n, roundUp: false })).toBe(200n);
    expect(estimateFeeForAmount(5_000n, { baseFee: 250n })).toBe(250n);
    expect(() => estimateFeeForAmount(-1n)).toThrow(RangeError);
    expect(() => estimateFeeForAmount(1n, { feeBps: -1 })).toThrow(RangeError);
  });

  it("supports fixed, percentile, and surge fee estimation strategies", () => {
    expect(estimateFee("fixed", { fee: 123 })).toBe(123);
    expect(estimateFee("percentile", { samples: [300, 100, 200], percentile: 50 })).toBe(200);
    expect(estimateFee("surge", { baseFee: 100, multiplier: 2.5 })).toBe(250);
    expect(() => estimateFee("unknown", {})).toThrow(/Unknown fee estimation strategy/);
  });

  it("uses the configured percentile and applies a surge multiplier under congestion", async () => {
    vi.spyOn(Horizon.Server.prototype, "feeStats").mockResolvedValue(stats(250, 300, 500) as any);

    const recommendation = await detectFeeSurge(horizonUrl, {
      percentile: "p95",
      surgeFeeMultiplier: 2,
      cacheTtlMs: 0,
    });

    expect(recommendation).toMatchObject({ observedFee: 500n, surgeActive: true, fee: 1_000n, multiplier: 2 });
  });

  it("does not exceed the configured maximum during a fee surge", async () => {
    vi.spyOn(Horizon.Server.prototype, "feeStats").mockResolvedValue(stats(500, 600, 900) as any);

    const recommendation = await detectFeeSurge(horizonUrl, {
      percentile: "p95",
      surgeFeeMultiplier: 4,
      maxFeeStroops: 2_000,
      cacheTtlMs: 0,
    });

    expect(recommendation.fee).toBe(2_000n);
  });

  it("returns a safe baseline recommendation when fee statistics are unavailable", async () => {
    vi.spyOn(Horizon.Server.prototype, "feeStats").mockRejectedValue(new Error("Horizon unavailable"));

    await expect(detectFeeSurge(horizonUrl)).resolves.toMatchObject({
      fee: 100n,
      baseFee: 100n,
      observedFee: 100n,
      surgeActive: false,
    });
  });
});
