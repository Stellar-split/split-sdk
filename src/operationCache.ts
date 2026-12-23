/**
 * Operation result caching layer (Issue #1489).
 *
 * Wraps {@link RequestCache} with operation-aware key generation, TTL
 * management, and invalidation helpers so repeated operation lookups
 * (e.g. Horizon operation records, simulation results) are served from
 * memory instead of re-fetching.
 */

import { RequestCache, generateCacheKey } from "./requestCache.js";
import type { CacheStats, RequestCacheOptions } from "./requestCache.js";

export const OPERATION_CACHE_NAMESPACE = "operation";

export interface OperationCacheOptions extends RequestCacheOptions {
  /** Default TTL for operation results in milliseconds (default: 30_000). */
  defaultTtlMs?: number;
}

export interface OperationCacheKeyParams {
  /** Operation id or hash. */
  id?: string;
  /** Transaction hash the operation belongs to. */
  txHash?: string;
  /** Account the operation is scoped to. */
  account?: string;
  /** Network the operation was observed on. */
  network?: string;
  /** Any additional discriminating parameters. */
  [key: string]: unknown;
}

/**
 * In-memory cache for operation results with TTL enforcement and
 * namespace/transaction-scoped invalidation.
 */
export class OperationCache<T = unknown> {
  private readonly cache: RequestCache<T>;

  constructor(options: OperationCacheOptions = {}) {
    this.cache = new RequestCache<T>({
      defaultTtlMs: options.defaultTtlMs ?? 30_000,
      maxEntries: options.maxEntries,
    });
  }

  /** Build a deterministic cache key for an operation lookup. */
  static key(params: OperationCacheKeyParams | string | number): string {
    return generateCacheKey(OPERATION_CACHE_NAMESPACE, params);
  }

  /** Retrieve a cached operation result, enforcing TTL. */
  get(key: string): T | undefined {
    return this.cache.get(key);
  }

  /** Store an operation result with an optional custom TTL. */
  set(key: string, value: T, ttlMs?: number): void {
    this.cache.set(key, value, ttlMs);
  }

  /** Check whether a valid, unexpired entry exists. */
  has(key: string): boolean {
    return this.cache.has(key);
  }

  /**
   * Return the cached operation result, or fetch and cache it on a miss.
   */
  async getOrFetch<R extends T>(
    key: string,
    fetchFn: () => Promise<R>,
    ttlMs?: number
  ): Promise<R> {
    return this.cache.getOrFetch(key, fetchFn, ttlMs);
  }

  /** Invalidate a single operation entry. */
  invalidate(key: string): boolean {
    return this.cache.invalidate(key);
  }

  /**
   * Invalidate every cached operation belonging to a transaction.
   * Operation keys embed the `txHash` parameter, so a predicate match on
   * the serialized key is sufficient and avoids re-parsing.
   */
  invalidateTransaction(txHash: string): number {
    const needle = `"txHash":${JSON.stringify(txHash)}`;
    return this.cache.invalidateByPredicate((key) => key.includes(needle));
  }

  /** Invalidate every cached operation for an account. */
  invalidateAccount(account: string): number {
    const needle = `"account":${JSON.stringify(account)}`;
    return this.cache.invalidateByPredicate((key) => key.includes(needle));
  }

  /** Invalidate all cached operations. */
  invalidateAll(): number {
    const size = this.cache.getStats().size;
    this.cache.clear();
    return size;
  }

  /** Live cache metrics. */
  getStats(): CacheStats {
    return this.cache.getStats();
  }

  /** Reset hit/miss/eviction/invalidation counters. */
  resetStats(): void {
    this.cache.resetStats();
  }
}
