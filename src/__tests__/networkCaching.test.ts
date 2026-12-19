import { afterEach, describe, expect, it, vi } from "vitest";
import { generateCacheKey, RequestCache } from "../requestCache.js";

describe("RequestCache", () => {
  afterEach(() => vi.useRealTimers());

  it("caches fetched responses and serves subsequent reads", async () => {
    const cache = new RequestCache<string>();
    const fetch = vi.fn(async () => "response");
    expect(await cache.getOrFetch("request", fetch)).toBe("response");
    expect(await cache.getOrFetch("request", fetch)).toBe("response");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("records cache hits and misses", () => {
    const cache = new RequestCache<string>();
    expect(cache.get("absent")).toBeUndefined();
    cache.set("present", "value");
    expect(cache.get("present")).toBe("value");
    expect(cache.getStats()).toMatchObject({ hits: 1, misses: 1, totalRequests: 2 });
  });

  it("expires entries when their TTL elapses", () => {
    vi.useFakeTimers();
    const cache = new RequestCache<string>({ defaultTtlMs: 50 });
    cache.set("key", "value");
    vi.advanceTimersByTime(51);
    expect(cache.get("key")).toBeUndefined();
  });

  it("uses a request-specific TTL", () => {
    vi.useFakeTimers();
    const cache = new RequestCache<string>({ defaultTtlMs: 100 });
    cache.set("key", "short", 10);
    vi.advanceTimersByTime(11);
    expect(cache.has("key")).toBe(false);
  });

  it("invalidates an individual key", () => {
    const cache = new RequestCache<string>();
    cache.set("a", "one");
    expect(cache.invalidate("a")).toBe(true);
    expect(cache.has("a")).toBe(false);
    expect(cache.getStats().invalidations).toBe(1);
  });

  it("invalidates entries by namespace", () => {
    const cache = new RequestCache<string>();
    cache.set("invoice:1", "one");
    cache.set("invoice:2", "two");
    cache.set("payment:1", "three");
    expect(cache.invalidateNamespace("invoice")).toBe(2);
    expect(cache.has("payment:1")).toBe(true);
  });

  it("generates equivalent keys when object properties are reordered", () => {
    expect(generateCacheKey("rpc", { b: 2, a: 1 })).toBe(generateCacheKey("rpc", { a: 1, b: 2 }));
  });

  it("evicts the least recently used entry at capacity", () => {
    const cache = new RequestCache<string>({ maxEntries: 2 });
    cache.set("a", "one");
    cache.set("b", "two");
    cache.get("a");
    cache.set("c", "three");
    expect(cache.has("a")).toBe(true);
    expect(cache.has("b")).toBe(false);
    expect(cache.getStats().evictions).toBe(1);
  });
});
