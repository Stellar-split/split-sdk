import { describe, expect, it, vi } from "vitest";
import { PriceOracle, type OracleProvider } from "../priceOracle.js";

const provider = (name: string, price: number): OracleProvider => ({
  name,
  fetcher: async () => ({ price, timestamp: Date.now() }),
});

describe("asset pricing and valuation", () => {
  it("tracks a normalized price for an asset", async () => {
    const oracle = new PriceOracle([provider("feed", 0.25)]);
    const result = await oracle.fetchPrice("XLM");
    expect(result).toMatchObject({ symbol: "XLM", price: 0.25 });
    expect(Number.isFinite(result.timestamp)).toBe(true);
  });

  it("values a holding using the tracked unit price", async () => {
    const oracle = new PriceOracle([provider("feed", 2.5)]);
    const [{ price }] = await oracle.fetchPrices(["USDC"]);
    const quantity = 4;
    expect(quantity * price).toBe(10);
  });

  it("fetches multiple asset prices in input order", async () => {
    const oracle = new PriceOracle([
      { name: "feed", fetcher: async (symbol) => ({ price: symbol === "XLM" ? 0.4 : 1 }) },
    ]);
    const prices = await oracle.fetchPrices(["XLM", "USDC"]);
    expect(prices.map(({ symbol, price }) => [symbol, price])).toEqual([
      ["XLM", 0.4],
      ["USDC", 1],
    ]);
  });

  it("rejects non-positive provider prices", async () => {
    const oracle = new PriceOracle([
      { name: "bad", fetcher: async () => ({ price: 0 }) },
    ]);
    await expect(oracle.fetchPrice("XLM")).rejects.toThrow(/Insufficient valid oracle prices/);
  });

  it("discards a price feed that is an outlier", async () => {
    const oracle = new PriceOracle(
      [provider("a", 10), provider("b", 10.2), provider("outlier", 100)],
      { maxDeviation: 0.1 },
    );
    expect((await oracle.fetchPrice("ASSET")).price).toBeCloseTo(10.1);
  });

  it("caches the last price for valuation during rate limiting", async () => {
    const fetcher = vi.fn(async () => ({ price: 3 }));
    const oracle = new PriceOracle([{ name: "feed", fetcher }], { rateLimitMs: 60_000 });
    const initial = await oracle.fetchPrice("ASSET");
    expect(await oracle.fetchPrice("ASSET")).toEqual(initial);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("emits price updates and provides unsubscribe behavior", async () => {
    const oracle = new PriceOracle([provider("feed", 7)]);
    const listener = vi.fn();
    const unsubscribe = oracle.onPriceUpdate(listener);
    await oracle.fetchPrice("ASSET");
    unsubscribe();
    await oracle.fetchPrice("OTHER");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ symbol: "ASSET", price: 7 }));
  });
});
