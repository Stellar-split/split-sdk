import { describe, expect, it } from "vitest";
import { simulateFill } from "../orderBookSampler.js";

describe("asset exchange order matching", () => {
  it("fills a buy across price levels in best-price order", () => {
    const fill = simulateFill(15n, [
      { price: "2", amount: "10" },
      { price: "3", amount: "10" },
    ]);

    expect(fill.filledAtLevels).toEqual([
      { price: 2, amountFilled: 10 },
      { price: 3, amountFilled: 5 },
    ]);
    expect(fill.estimatedCost).toBe(35);
    expect(fill.filledFraction).toBe(1);
  });

  it("reports partial fills when order book liquidity is insufficient", () => {
    const fill = simulateFill(12n, [{ price: "2.5", amount: "8" }]);
    expect(fill.filledFraction).toBeCloseTo(2 / 3);
    expect(fill.estimatedCost).toBe(20);
  });

  it("returns a complete zero-cost fill for a non-positive order", () => {
    const fill = simulateFill(0n, [{ price: "2", amount: "10" }]);
    expect(fill.filledFraction).toBe(1);
    expect(fill.filledAtLevels).toEqual([]);
    expect(fill.estimatedCost).toBe(0);
  });

  it("returns no fill when the order book is empty", () => {
    expect(simulateFill(5n, [])).toMatchObject({
      estimatedCost: 0,
      filledFraction: 0,
      filledAtLevels: [],
    });
  });

  it("skips malformed and zero-liquidity levels", () => {
    const fill = simulateFill(3n, [
      { price: "invalid", amount: "5" },
      { price: "1", amount: "0" },
      { price: "4", amount: "3" },
    ]);
    expect(fill.estimatedCost).toBe(12);
    expect(fill.bestPrice).toBe(4);
  });

  it("calculates slippage from the best and worst matched prices", () => {
    const fill = simulateFill(15n, [
      { price: "2", amount: "10" },
      { price: "3", amount: "10" },
    ]);
    expect(fill.slippagePercent).toBe(50);
    expect(fill.bestPrice).toBe(2);
    expect(fill.worstPrice).toBe(3);
  });
});
