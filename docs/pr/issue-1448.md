# Issue #1448 — Implement Advanced Caching Strategies

## Overview

The SDK ships a layered caching stack. Each layer targets a different problem:

| Cache | File | Problem solved |
|-------|------|---------------|
| `SimpleCache` / `Cache` | `src/cache.ts` | General-purpose TTL + LRU for any key-value data |
| `OptimisticCache` | `src/cache/OptimisticCache.ts` | Instant UI updates with stale-while-revalidate and rollback |
| `RequestCache` | `src/requestCache.ts` | LRU + TTL for RPC results with namespace invalidation |
| `QueryResultCache` | `src/queryResultCache.ts` | Per-query-type TTL with mutation-triggered invalidation |
| `RateCache` | `src/rateCache.ts` | Exchange-rate TTL with background pre-warming |
| `SequenceCache` | `src/sequenceCache.ts` | Stellar account sequence numbers with conflict recovery |
| `ContractAbiCache` | `src/abiCache.ts` | Soroban contract ABIs with LRU storage and lazy loading |

---

## 1. SimpleCache — General-purpose TTL + LRU cache

**File:** `src/cache.ts`

```typescript
import { SimpleCache } from '@stellar-split/sdk';

const cache = new SimpleCache<Invoice>({
  enabled: true,
  ttlMs: 60_000,          // 60 s default TTL
  maxEntries: 1000,       // LRU eviction after this many entries
  compression: { enabled: true, threshold: 2048 },  // compress values > 2 KB
  debug: { enabled: false },
});

cache.set('invoice:INV-001', invoice);
cache.set('invoice:INV-002', invoice2, 30_000);  // per-entry TTL override

cache.get('invoice:INV-001');   // → Invoice | undefined (checks TTL, refreshes LRU order)
cache.has('invoice:INV-001');   // → boolean (no LRU refresh)

// Method-scoped invalidation (clears all keys starting with "getInvoice:")
cache.invalidate('getInvoice');

// Key pattern invalidation
cache.invalidateWhere(/^invoice:/);
cache.invalidateWhere((key) => key.includes('INV-001'));

cache.clear();
```

### Statistics

```typescript
const stats = cache.getStats();
// {
//   hits: 42, misses: 8, hitRate: 0.84,
//   size: 150, evictions: 3, compressions: 2,
//   decompressions: 1, bytesSaved: 4096
// }
```

### Cache events

```typescript
const unsubscribe = cache.on((event) => {
  // event.type: "hit" | "miss" | "set" | "evict" | "invalidate" | "expire" | "compress" | "decompress"
  if (event.type === 'evict') console.warn('Cache eviction', event.key);
});
unsubscribe();
```

### Debug mode

```typescript
const dbg = cache.getDebugMode();
dbg.enable();
dbg.log('[cache] warm-up complete');
dbg.disable();
dbg.onChange((enabled) => console.log('cache debug:', enabled));
```

### Compression

`CacheCompressor` applies a dictionary substitution (common JSON tokens → single control characters) followed by run-length encoding. It is lossless and transparent — values are decompressed automatically on `get`. Compression only occurs when the serialized payload exceeds the `threshold` (default 1024 bytes).

---

## 2. Cache — Lightweight TTL map

**File:** `src/cache.ts`

```typescript
import { Cache } from '@stellar-split/sdk';

const cache = new Cache<Account>(30_000);  // 30 s TTL

cache.set('GABC…', account);
cache.set('GDEF…', account2, 10_000);  // per-entry TTL override
cache.get('GABC…');      // undefined after TTL elapses
cache.has('GABC…');
cache.purgeExpired();    // sweep expired entries in bulk
cache.delete('GABC…');
cache.clear();
cache.size;              // current entry count
```

---

## 3. OptimisticCache — Stale-while-revalidate + rollback

**File:** `src/cache/OptimisticCache.ts`

Designed for UIs that need instant feedback. An optimistic write is applied immediately; a background re-fetch confirms or rolls back the prediction.

### Basic usage

```typescript
import { OptimisticCache } from '@stellar-split/sdk';

const cache = new OptimisticCache<Invoice>(undefined, {
  defaultTtlMs: 60_000,
  staleWhileRevalidateMs: 30_000,  // serve stale + refresh for 30 s past TTL
});

// Write a committed value
cache.set('INV-001', invoice, 60_000);

// Read (synchronous, returns stale while revalidation is in flight)
const current = cache.get('INV-001');
```

### Optimistic writes

```typescript
const { commit, rollback, key } = cache.applyOptimistic(
  'INV-001',
  /* predictedValue */ { ...invoice, status: 'Paid' },
  /* rollbackValue  */ invoice,
);

// If the network confirms: persist the prediction
commit();

// If the network rejects: restore the previous value
rollback();
// → fires onRollback handlers
```

Multiple concurrent optimistic mutations on the same invoice queue up. Rolling back mutation N restores the value that was visible before that mutation, leaving earlier pending mutations untouched.

### Stale-while-revalidate read

```typescript
// Read with an async fetcher. Serves stale data immediately if within
// staleWhileRevalidateMs; refreshes in the background.
const invoice = await cache.read('INV-001', async (key) => {
  return client.getInvoice(key);
}, 60_000);
```

At most one revalidation runs per key at a time — concurrent callers all receive the stale value and do not cause a request stampede.

### Events

```typescript
cache.onRollback((event) => {
  // { key, invoiceId, version, restoredValue }
  console.warn('Optimistic rollback', event);
});

cache.onEvent((event) => {
  // event.type: "hit" | "miss" | "set" | "expire" | "invalidate"
});

cache.onRevalidateError((event) => {
  // { key, error }
  console.error('Background revalidation failed', event.key, event.error);
});
```

### Invalidation

```typescript
cache.invalidate('INV-001');   // drops pending mutations + base value
cache.invalidateAll();
cache.pendingCount;            // number of uncommitted optimistic mutations
```

---

## 4. RequestCache — LRU + TTL for RPC results

**File:** `src/requestCache.ts`

```typescript
import { RequestCache, generateCacheKey } from '@stellar-split/sdk';

const cache = new RequestCache<unknown>({
  defaultTtlMs: 60_000,
  maxEntries: 1000,
});

// Manual get/set
const key = generateCacheKey('getInvoice', { id: 'INV-001' });
cache.set(key, invoice);
cache.get(key);  // → invoice | undefined

// Fetch-on-miss (the preferred pattern)
const result = await cache.getOrFetch(
  key,
  () => client.getInvoice('INV-001'),
  60_000,
);

// Targeted invalidation
cache.invalidate(key);
cache.invalidateNamespace('getInvoice');           // all keys starting with "getInvoice:"
cache.invalidateByPredicate((k, v) => k.includes('INV-001'));

// Domain helpers
cache.cacheInvoice('INV-001', invoice, 30_000);
cache.getCachedInvoice('INV-001');
cache.invalidateInvoice('INV-001');

cache.cacheAccount('GABC…', accountData);
cache.getCachedAccount('GABC…');
```

### Key generation

```typescript
generateCacheKey('getInvoice', { id: 'INV-001', token: 'USDC' });
// → "getInvoice:{"id":"INV-001","token":"USDC"}"
// Parameters are sorted recursively, so order does not affect the key.
```

### Statistics

```typescript
const stats = cache.getStats();
// { hits, misses, totalRequests, hitRate, size, maxEntries, evictions, invalidations }
cache.resetStats();
```

---

## 5. QueryResultCache — Per-query-type TTL with mutation invalidation

**File:** `src/queryResultCache.ts`

```typescript
import { QueryResultCache, buildCacheKey } from '@stellar-split/sdk';

const cache = new QueryResultCache({
  queryTtlMap: {
    getInvoice:  30_000,  // short TTL — frequently mutated
    listInvoices: 10_000,
    getAccount:  120_000, // longer TTL — rarely changes
  },
  defaultTtlMs: 30_000,
  maxSize: 500,
});

// Cache-aside pattern
const invoice = await cache.wrap(
  'getInvoice',
  { id: 'INV-001' },
  () => client.getInvoice('INV-001'),
);

// After a mutation, invalidate affected query types
await client.pay({ invoiceId: 'INV-001', … });
cache.invalidateOnMutation(['getInvoice', 'listInvoices']);

// Invalidate all keys sharing a namespace prefix
cache.invalidateNamespace('getInvoice:{"id":"INV-001"');

// Metrics
cache.getMetrics();
// { hits: 20, misses: 5, hitRate: 0.8, size: 25 }

cache.clear();
```

### How TTL lookup works

For a `wrap('getInvoice', params, fn)` call:
1. Build key: `buildCacheKey('getInvoice', params)`.
2. Check store for a valid, unexpired entry.
3. On hit, return cached value.
4. On miss, call `fn()`, store result with TTL = `queryTtlMap['getInvoice'] ?? defaultTtlMs`.

---

## 6. RateCache — Exchange-rate TTL with background refresh

**File:** `src/rateCache.ts`

```typescript
import { RateCache } from '@stellar-split/sdk';

const rateCache = new RateCache<number>(
  async (from, to) => externalOracle.getPrice(from, to),
  { ttlMs: 60_000, maxSize: 100 },
);

// Async fetch-on-miss
const usdcRate = await rateCache.getRate('USDC', 'USD');

// Synchronous read (no fetch)
const cached = rateCache.get('USDC', 'USD');  // undefined if expired/absent

// Manual write
rateCache.set('XLM', 'USD', 0.108);

// Background pre-warming: re-fetches all pairs at 80% of TTL
rateCache.start();
// ... later ...
rateCache.stop();

// Statistics
rateCache.getStats();
// { hits, misses, oracleFetches, evictions, expirations, size }
rateCache.resetStats();

// Invalidation
rateCache.invalidate('USDC', 'USD');
rateCache.invalidateAll();
```

Background refresh (`start()`) sets up an interval at `ttlMs × 0.8`. Every cached pair is re-fetched before its TTL elapses, so production reads never incur cold-fetch latency at TTL boundaries.

---

## 7. SequenceCache — Stellar account sequence numbers

**File:** `src/sequenceCache.ts`

Avoids a Horizon round-trip on every transaction by tracking sequence numbers locally, with automatic conflict recovery.

```typescript
import { SequenceCache, isSequenceTooOld } from '@stellar-split/sdk';

const seqCache = new SequenceCache('https://horizon.stellar.org', {
  ttlMs: 30_000,
  maxEntries: 10_000,
});

// Get the next sequence number (fetches from Horizon on first call)
const seq = await seqCache.getSequence('GABC…');

// Inspect without consuming
seqCache.peekSequence('GABC…');  // → bigint | undefined

// When Horizon rejects with tx_bad_seq:
try {
  await submitTx(tx);
} catch (err) {
  if (isSequenceTooOld(err)) {
    await seqCache.handleSequenceConflict('GABC…', tx.sequence);
    // The next getSequence() call re-fetches from Horizon.
  }
}

// Force re-fetch
await seqCache.invalidate('GABC…');
await seqCache.refresh('GABC…');

// Full reset after a catastrophic conflict
await seqCache.recover('GABC…');

// Nonce tracking stats
seqCache.getNonceStats('GABC…');

seqCache.clear();
seqCache.size;  // number of cached accounts
```

### State machine

Each cached entry transitions through three states:

```
valid ──────────► invalidated ──────────► refreshing
  ▲                                            │
  └────────────────────────────────────────────┘
            (Horizon fetch succeeds)
```

An illegal transition (e.g. `valid → refreshing` without passing through `invalidated`) throws `StateTransitionError`. This prevents concurrent fetch storms when multiple callers detect a conflict simultaneously.

---

## 8. ContractAbiCache — Soroban ABI caching

**File:** `src/abiCache.ts`

```typescript
import {
  ContractAbiCache,
  MemoryAbiStorage,
  StaticContractAbiFetcher,
} from '@stellar-split/sdk';

// Use a real RPC fetcher in production, StaticContractAbiFetcher for tests
const fetcher = new StaticContractAbiFetcher();
fetcher.registerAbi('CCONTRACT…', myAbi);

const abiCache = new ContractAbiCache({
  fetcher,
  ttlMs: 3_600_000,     // 1 hour
  maxEntries: 500,
  maxStorageBytes: 5 * 1024 * 1024,  // 5 MB
  compact: true,        // strip docstrings to save storage
});

// Fetch (cached after first call)
const abi = await abiCache.get('CCONTRACT…');

// Check without fetching
await abiCache.has('CCONTRACT…');

// Targeted invalidation
await abiCache.invalidate('CCONTRACT…');
await abiCache.invalidateByWasmHash('deadbeef…');  // all ABIs for a given WASM hash
await abiCache.invalidateExpired();                // GC pass

// Statistics
const stats = await abiCache.getStats();
// { hits, misses, hitRate, entryCount, storageBytes, evictions }
```

### Storage backends

```typescript
import { MemoryAbiStorage, AdapterAbiStorage, MemoryStorageAdapter } from '@stellar-split/sdk';

// In-memory LRU (default)
const memory = new MemoryAbiStorage({ maxEntries: 500, maxBytes: 5 * 1024 * 1024 });
memory.collectGarbage();     // remove expired entries
memory.getMemoryStats();     // { entryCount, storageBytes, utilization, evictions, … }

// Backed by an external adapter (e.g. localStorage, sessionStorage)
const adapter = new AdapterAbiStorage(new MemoryStorageAdapter(), 'abi:');
```

### LazyModuleRegistry

Co-located in `src/abiCache.ts`, the `LazyModuleRegistry` resolves SDK modules on demand:

```typescript
import { LazyModuleRegistry } from '@stellar-split/sdk';

const registry = new LazyModuleRegistry();

registry.register({
  name: 'payments',
  dependencies: ['invoices'],
  loader: () => import('./payments.js'),
});

const paymentsModule = await registry.load<typeof import('./payments.js')>('payments');

registry.getMetrics();
// { payments: { loads: 1, successes: 1, failures: 0, totalLoadMs: 42, lastLoadedAt: … } }
```

---

## 9. NonceDeduplicator — Request deduplication

**File:** `src/cache.ts`

```typescript
import { NonceDeduplicator } from '@stellar-split/sdk';

const dedup = new NonceDeduplicator({
  enabled: true,
  ttlMs: 300_000,    // remember nonces for 5 minutes
  maxEntries: 1000,
});

dedup.on('dedup', (event) => {
  // event.outcome: "accepted" | "duplicate"
  if (event.outcome === 'duplicate') metrics.counter('nonce.duplicates').inc();
});

function handleRequest(nonce: string, params: PayParams) {
  if (dedup.isDuplicate(nonce)) {
    throw new Error(`Duplicate request (nonce: ${nonce})`);
  }
  return client.pay(params);
}
```

---

## 10. Choosing the right cache

```
                    ┌─────────────────────────────────────────────────────────┐
                    │               What are you caching?                    │
                    └────────────────────────┬────────────────────────────────┘
                                             │
              ┌──────────────────────────────┴───────────────────────────────┐
              │                              │                               │
     Exchange rates                   Invoice / account              Contract ABIs
        RateCache                         data                       ContractAbiCache
    (background refresh)                   │
                                           │
              ┌────────────────────────────┴─────────────────────┐
              │                                                   │
    Need instant UI feedback              Need query-type TTL / mutation invalidation
    with optimistic updates?              QueryResultCache
    OptimisticCache                       (wrap, invalidateOnMutation)
              │
    Need generic LRU + TTL?
    RequestCache or SimpleCache
              │
    Need sequence numbers?
    SequenceCache (conflict-aware)
```

---

## 11. CacheStats type reference

Most cache implementations expose a `getStats()` method returning some variant of:

| Field | Type | Description |
|-------|------|-------------|
| `hits` | `number` | Reads that returned a live value |
| `misses` | `number` | Reads that returned `undefined` (miss or expired) |
| `hitRate` | `number` | `hits / (hits + misses)` |
| `size` | `number` | Current number of stored entries |
| `evictions` | `number` | Entries removed to enforce `maxEntries` |
| `invalidations` | `number` | Entries removed by explicit `invalidate*` calls |
| `expirations` | `number` | Entries removed because their TTL elapsed on read |
