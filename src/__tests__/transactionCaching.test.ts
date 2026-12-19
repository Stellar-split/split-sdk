import { describe, expect, it } from "vitest";
import { RequestCache, generateCacheKey } from "../requestCache.js";

describe("transaction result caching", () => {
  it("reuses a cached transaction result without repeating the fetch", async () => {
    const cache = new RequestCache<string>({ defaultTtlMs: 5_000 });
    const fetchResult = async () => "tx-result-1";
    const key = generateCacheKey("transaction", { hash: "abc", network: "testnet" });

    await expect(cache.getOrFetch(key, fetchResult)).resolves.toBe("tx-result-1");
    await expect(cache.getOrFetch(key, async () => "unexpected-refetch")).resolves.toBe("tx-result-1");
    expect(cache.getStats().hits).toBe(1);
  });

  it("invalidates transaction results by namespace after a transaction update", async () => {
    const cache = new RequestCache<string>({ defaultTtlMs: 5_000 });
    const first = generateCacheKey("transaction", { hash: "abc" });
    const second = generateCacheKey("transaction", { hash: "def" });
    const unrelated = generateCacheKey("account", { id: "GACCOUNT" });
    cache.set(first, "confirmed");
    cache.set(second, "pending");
    cache.set(unrelated, "account-state");

    expect(cache.invalidateNamespace("transaction")).toBe(2);
    expect(cache.has(first)).toBe(false);
    expect(cache.has(second)).toBe(false);
    expect(cache.get(unrelated)).toBe("account-state");
  });

  it("expires cached transaction results after their time to live", async () => {
    const cache = new RequestCache<string>({ defaultTtlMs: 5_000 });
    const key = generateCacheKey("transaction", "abc");
    cache.set(key, "old-result", 0);

    expect(cache.has(key)).toBe(false);
    await expect(cache.getOrFetch(key, async () => "fresh-result")).resolves.toBe("fresh-result");
    expect(cache.getStats().misses).toBe(1);
  });
});
