/**
 * CachingLayer — intelligent caching layer for SDK operations.
 *
 * Wraps {@link RequestCache} with:
 *  - per-operation TTL overrides (operation name -> TTL ms)
 *  - dependency-based invalidation (a mutation invalidates every cached
 *    operation that depends on the affected resource)
 *  - in-flight request coalescing so concurrent identical reads share one
 *    fetch
 *  - hit/miss/coalescing metrics
 *
 * Issue #1474.
 */

import { RequestCache, generateCacheKey } from "./requestCache.js";
import type { CacheStats, RequestCacheOptions } from "./requestCache.js";

export interface CachingLayerOptions extends RequestCacheOptions {
  /** Per-operation TTL overrides, e.g. `{ getInvoice: 5_000 }`. */
  operationTtlMs?: Record<string, number>;
  /** Map of operation name -> resource tags it depends on. */
  dependencies?: Record<string, string[]>;
}

export interface CachingLayerStats extends CacheStats {
  /** Number of fetches that were coalesced onto an in-flight request. */
  coalesced: number;
  /** Number of dependency-driven invalidations performed. */
  dependencyInvalidations: number;
}

interface InFlightEntry {
  promise: Promise<unknown>;
}

export class CachingLayer<T = unknown> {
  private readonly cache: RequestCache<T>;
  private readonly operationTtlMs: Record<string, number>;
  private readonly dependencies: Record<string, string[]>;
  private readonly inFlight = new Map<string, InFlightEntry>();
  private coalesced = 0;
  private dependencyInvalidations = 0;

  constructor(options: CachingLayerOptions = {}) {
    this.cache = new RequestCache<T>({
      defaultTtlMs: options.defaultTtlMs,
      maxEntries: options.maxEntries,
    });
    this.operationTtlMs = { ...(options.operationTtlMs ?? {}) };
    this.dependencies = { ...(options.dependencies ?? {}) };
  }

  /** Build the cache key for an operation + params. */
  key(operation: string, params?: Record<string, unknown> | string | number | boolean | null): string {
    return generateCacheKey(operation, params);
  }

  /** Read a cached value without fetching. */
  get(operation: string, params?: Record<string, unknown> | string | number | boolean | null): T | undefined {
    return this.cache.get(this.key(operation, params));
  }

  /** Write a value for an operation, honouring the operation TTL override. */
  set(
    operation: string,
    params: Record<string, unknown> | string | number | boolean | null | undefined,
    value: T,
    ttlMs?: number,
  ): void {
    this.cache.set(this.key(operation, params), value, ttlMs ?? this.operationTtlMs[operation]);
  }

  /**
   * Return the cached value for an operation, or run `fetchFn` on a miss.
   * Concurrent calls for the same key share a single in-flight fetch.
   */
  async getOrFetch<R extends T>(
    operation: string,
    params: Record<string, unknown> | string | number | boolean | null | undefined,
    fetchFn: () => Promise<R>,
    ttlMs?: number,
  ): Promise<R> {
    const key = this.key(operation, params);
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached as R;
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      this.coalesced++;
      return pending.promise as Promise<R>;
    }

    const promise = (async () => {
      try {
        const fresh = await fetchFn();
        this.cache.set(key, fresh, ttlMs ?? this.operationTtlMs[operation]);
        return fresh;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, { promise });
    return promise;
  }

  /** Invalidate a single operation entry. */
  invalidate(
    operation: string,
    params?: Record<string, unknown> | string | number | boolean | null,
  ): boolean {
    return this.cache.invalidate(this.key(operation, params));
  }

  /** Invalidate every cached entry for an operation namespace. */
  invalidateOperation(operation: string): number {
    return this.cache.invalidateNamespace(operation);
  }

  /**
   * Invalidate every cached operation that depends on `resource`.
   * Returns the number of entries removed.
   */
  invalidateResource(resource: string): number {
    const affected = Object.entries(this.dependencies)
      .filter(([, deps]) => deps.includes(resource))
      .map(([operation]) => operation);

    let removed = 0;
    for (const operation of affected) {
      removed += this.cache.invalidateNamespace(operation);
    }
    this.dependencyInvalidations += removed;
    return removed;
  }

  /** Clear all cached entries and in-flight tracking. */
  clear(): void {
    this.cache.clear();
    this.inFlight.clear();
  }

  /** Live metrics for the caching layer. */
  getStats(): CachingLayerStats {
    return {
      ...this.cache.getStats(),
      coalesced: this.coalesced,
      dependencyInvalidations: this.dependencyInvalidations,
    };
  }

  /** Reset all counters. */
  resetStats(): void {
    this.cache.resetStats();
    this.coalesced = 0;
    this.dependencyInvalidations = 0;
  }
}

/** Convenience factory for a default-configured caching layer. */
export function createCachingLayer<T = unknown>(options?: CachingLayerOptions): CachingLayer<T> {
  return new CachingLayer<T>(options);
}
