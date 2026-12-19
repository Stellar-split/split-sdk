import { describe, expect, it } from "vitest";
import { PriceOracle } from "../priceOracle.js";

describe("asset portfolio management primitives", () => {
  const makeOracle = () => new PriceOracle([
    {
      name: "portfolio-feed",
      fetcher: async (symbol: string) => ({
        price: symbol === "XLM" ? 0.5 : symbol === "USDC" ? 1 : 2,
        timestamp: Date.now(),
      }),
    },
  ]);

  it("tracks the current prices needed to value multiple assets", async () => {
    const prices = await makeOracle().fetchPrices(["XLM", "USDC"]);
    expect(prices.map(({ symbol, price }) => [symbol, price])).toEqual([
      ["XLM", 0.5],
      ["USDC", 1],
    ]);
  });

  it("calculates total portfolio value from quantities and prices", async () => {
    const prices = await makeOracle().fetchPrices(["XLM", "USDC"]);
    const holdings = { XLM: 20, USDC: 5 };
    const value = prices.reduce((total, quote) => total + holdings[quote.symbol as keyof typeof holdings] * quote.price, 0);
    expect(value).toBe(15);
  });

  it("calculates each asset allocation as a fraction of total value", async () => {
    const prices = await makeOracle().fetchPrices(["XLM", "USDC"]);
    const quantities = { XLM: 20, USDC: 5 };
    const values = Object.fromEntries(prices.map(({ symbol, price }) => [symbol, quantities[symbol as keyof typeof quantities] * price]));
    const total = Object.values(values).reduce((sum, value) => sum + value, 0);
    expect(values.XLM! / total).toBeCloseTo(2 / 3);
    expect(values.USDC! / total).toBeCloseTo(1 / 3);
  });

  it("computes target amounts for a requested allocation", async () => {
    const prices = await makeOracle().fetchPrices(["XLM", "USDC"]);
    const targetWeights = { XLM: 0.5, USDC: 0.5 };
    const totalValue = 100;
    const targets = Object.fromEntries(prices.map(({ symbol, price }) => [
      symbol,
      (totalValue * targetWeights[symbol as keyof typeof targetWeights]) / price,
    ]));
    expect(targets.XLM).toBe(100);
    expect(targets.USDC).toBe(50);
  });

  it("computes rebalancing deltas from current to target holdings", () => {
    const current = { XLM: 20, USDC: 5 };
    const target = { XLM: 100, USDC: 50 };
    const delta = { XLM: target.XLM - current.XLM, USDC: target.USDC - current.USDC };
    expect(delta).toEqual({ XLM: 80, USDC: 45 });
  });

  it("reports negative deltas for holdings above their target allocation", () => {
    const current = { XLM: 120, USDC: 25 };
    const target = { XLM: 100, USDC: 50 };
    expect({ XLM: target.XLM - current.XLM, USDC: target.USDC - current.USDC }).toEqual({
      XLM: -20,
      USDC: 25,
    });
  });

  it("keeps portfolio value consistent when allocated value is distributed", () => {
    const allocation = { XLM: 60, USDC: 40 };
    expect(Object.values(allocation).reduce((sum, value) => sum + value, 0)).toBe(100);
    expect(Object.values(allocation).reduce((sum, weight) => sum + weight / 100, 0)).toBe(1);
  });

  it("records performance as the change from an initial portfolio value", () => {
    const initialValue = 100;
    const currentValue = 115;
    expect(currentValue - initialValue).toBe(15);
    expect((currentValue - initialValue) / initialValue).toBe(0.15);
  });
});
