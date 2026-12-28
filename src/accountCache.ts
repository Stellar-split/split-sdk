/**
 * Smart account caching layer with TTL management, LRU eviction,
 * in-flight read coalescing, and targeted invalidation for StellarSplit SDK.
 */

import { generateCacheKey, RequestCache } from "./requestCache.js";

export interface AccountCacheOptions {
  /** Default time-to-live in milliseconds for cached accounts (default: 30_000). */
  defaultTtlMs?: number;
  /** Maximum number of accounts retained before LRU eviction (default: 500). */
  maxEntries?: number;
}

export interface AccountCacheStats {
  hits: number;
  misses: number;
  totalRequests: number;
  hitRate: number;
  size: number;
  maxEntries: number;
  evictions: number;
  invalidations: number;
  coalesced: number;
}

const ACCOUNT_NAMESPACE = "account";

/**
 * Caches account records keyed by account id.
 *
 * - TTL starts only after a successful fetch, so failed reads are never cached.
 * - Concurrent reads for the same account share a single in-flight fetch.
 * - Least-recently-used entries are evicted once `maxEntries` is exceeded.
 */
export class AccountCache<T = unknown> {
  private readonly cache: RequestCache<T>;
  private readonly inFlight = new Map<string, Promise<T>>();
  private coalesced = 0;

  constructor(options: AccountCacheOptions = {}) {
    this.cache = new RequestCache<T>({
      defaultTtlMs: options.defaultTtlMs ?? 30_000,
      maxEntries: options.maxEntries ?? 500,
    });
  }

  private keyFor(accountId: string): string {
    return generateCacheKey(ACCOUNT_NAMESPACE, { id: accountId });
  }

  /** Return a cached account if present and unexpired. */
  get(accountId: string): T | undefined {
    return this.cache.get(this.keyFor(accountId));
  }

  /** Check whether a valid, unexpired entry exists for the account. */
  has(accountId: string): boolean {
    return this.cache.has(this.keyFor(accountId));
  }

  /** Store an account record, starting its TTL from now. */
  set(accountId: string, account: T, ttlMs?: number): void {
    this.cache.set(this.keyFor(accountId), account, ttlMs);
  }

  /**
   * Read an account from cache, or fetch it on a miss.
   *
   * Concurrent calls for the same account coalesce onto a single fetch.
   * The TTL is only started after the fetch resolves successfully.
   */
  async getOrFetch(
    accountId: string,
    fetchFn: () => Promise<T>,
    ttlMs?: number
  ): Promise<T> {
    const key = this.keyFor(accountId);
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      this.coalesced++;
      return pending;
    }

    const promise = (async () => {
      try {
        const fresh = await fetchFn();
        this.cache.set(key, fresh, ttlMs);
        return fresh;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  /** Invalidate a single account. */
  invalidate(accountId: string): boolean {
    return this.cache.invalidate(this.keyFor(accountId));
  }

  /** Invalidate every cached account. */
  invalidateAll(): number {
    return this.cache.invalidateNamespace(ACCOUNT_NAMESPACE);
  }

  /** Invalidate accounts matching a predicate over the account id and value. */
  invalidateByPredicate(predicate: (accountId: string, account: T) => boolean): number {
    const prefix = `${ACCOUNT_NAMESPACE}:`;
    return this.cache.invalidateByPredicate((key, value) => {
      if (!key.startsWith(prefix)) return false;
      const accountId = extractAccountId(key);
      return predicate(accountId, value);
    });
  }

  /** Snapshot of cache metrics. */
  getStats(): AccountCacheStats {
    return { ...this.cache.getStats(), coalesced: this.coalesced };
  }

  /** Drop all cached entries and metrics. */
  clear(): void {
    this.cache.clear();
    this.inFlight.clear();
    this.coalesced = 0;
  }
}

function extractAccountId(key: string): string {
  const match = /"id":("(?:[^"\\]|\\.)*")/.exec(key);
  if (!match) return key;
  try {
    return JSON.parse(match[1] as string) as string;
  } catch {
    return key;
  }
}
