# Issue #1452 — Implement SDK Logging System

## Overview

The SDK ships two complementary logging layers:

| Component | File | Purpose |
|-----------|------|---------|
| `SdkLogger` / `Logger` | `src/logger.ts` | Full-featured structured logger with sinks, formatters, child namespaces, redaction, and stats |
| `Logger` / `LogAggregator` | `src/logging.ts` | Lightweight in-process buffer for filtering, analytics, and test assertions |

---

## 1. SdkLogger — structured production logger

**File:** `src/logger.ts`

### Construction

```typescript
import { SdkLogger } from '@stellar-split/sdk';

const logger = new SdkLogger({
  level: 'info',          // 'debug' | 'info' | 'warn' | 'error' | 'none'
  namespace: 'payments',  // prefix on every log line
  redactSensitive: true,  // scrub secrets from context values (default: true)
});
```

The level can also be set via environment variable — `SPLIT_SDK_LOG_LEVEL=debug` or `DEBUG=stellar-split` — without touching code.

### Logging methods

```typescript
logger.debug('Fetching invoice', { invoiceId: 'INV-001' });
logger.info('Payment submitted', { txHash: 'abc123' });
logger.warn('Rate limit approaching', { remaining: 5 });
logger.error('Transaction failed', { code: 'tx_bad_seq', attempt: 3 });
```

Each call accepts an optional `context` object that is merged into the structured log entry.

### Level control

```typescript
logger.getLevel();              // → LogLevel enum value
logger.setLevel('warn');        // suppress debug + info at runtime
logger.isEnabled('debug');      // → false (after setLevel('warn'))
```

### Child loggers

Child loggers inherit the parent's level, sink, formatter, and redaction settings, appending a sub-namespace.

```typescript
const invoiceLogger = logger.child('invoices');
// emits as namespace "payments:invoices"

const txLogger = invoiceLogger.child('tx');
// emits as namespace "payments:invoices:tx"
```

### Custom sinks

A sink is a function `(entry: LogEntry, formattedMessage: string) => void`. Replace the default `console.*` sink with any destination:

```typescript
import type { LogEntry } from '@stellar-split/sdk';

logger.setSink((entry: LogEntry, formatted: string) => {
  // Write to Datadog, file, remote API, etc.
  myObservabilityPlatform.ingest({ ...entry, msg: formatted });
});
```

### Custom formatters

```typescript
import type { LogEntry } from '@stellar-split/sdk';

// JSON-lines formatter
logger.setFormatter((entry: LogEntry) =>
  JSON.stringify({
    ts: entry.isoTime,
    level: entry.levelName,
    ns: entry.namespace,
    msg: entry.message,
    ...entry.context,
  })
);
```

### Sensitive-value redaction

When `redactSensitive: true` (default), the logger scans both the message string and the context object for values whose keys match common secret patterns (`secret`, `key`, `token`, `password`, `seed`, `mnemonic`, `privateKey`, etc.) and replaces them with `[REDACTED]`. This runs automatically on every log call.

### Log filters

Supply a predicate to suppress entries matching custom criteria:

```typescript
import type { LogEntry } from '@stellar-split/sdk';

const logger = new SdkLogger({
  level: 'debug',
  filter: (entry: LogEntry) =>
    // Only emit entries from the 'payments' namespace
    entry.namespace.startsWith('payments'),
});
```

### Statistics

```typescript
const stats = logger.getStats();
// {
//   attempted: 120,
//   emitted: 95,
//   suppressedByLevel: 20,
//   suppressedByFilter: 5,
//   emittedByLevel: { DEBUG: 10, INFO: 60, WARN: 20, ERROR: 5 }
// }

logger.resetStats();
```

### LogEntry shape

| Field | Type | Description |
|-------|------|-------------|
| `timestamp` | `number` | Unix ms |
| `isoTime` | `string` | ISO 8601 string |
| `level` | `LogLevel` | Numeric enum value |
| `levelName` | `"DEBUG" \| "INFO" \| "WARN" \| "ERROR"` | String label |
| `namespace` | `string` | Logger namespace |
| `message` | `string` | Log message (redacted if sensitive) |
| `context` | `Record<string, unknown> \| undefined` | Structured context (redacted) |

---

## 2. Logger + LogAggregator — in-process buffer

**File:** `src/logging.ts`

Useful for tests, in-memory dashboards, and feeding entries to downstream analytics.

### Basic usage

```typescript
import { createLogger, LogAggregator } from '@stellar-split/sdk';

const agg = new LogAggregator(500); // buffer up to 500 entries

const logger = createLogger({
  minLevel: 'debug',
  context: { service: 'split-sdk' },
  sink: (entry) => agg.add(entry),
});

logger.info('SDK initialised');
logger.warn('Retrying RPC call', { attempt: 2 });
```

### Context inheritance

`withContext` returns a new logger that merges extra fields into every entry it emits:

```typescript
const reqLogger = logger.withContext({ requestId: 'req-abc' });
reqLogger.info('Processing payment');
// entry.context → { service: 'split-sdk', requestId: 'req-abc' }
```

### Reading and filtering entries

```typescript
agg.all();   // all buffered entries

// Filter by level
agg.filter({ minLevel: 'warn' });

// Filter by exact levels
agg.filter({ levels: ['error'] });

// Filter by context values
agg.filter({ context: { service: 'split-sdk' } });

// Filter by message substring
agg.filter({ messageIncludes: 'RPC' });

// Filter by time range (ISO strings)
agg.filter({ since: '2026-12-20T00:00:00.000Z', until: '2026-12-20T23:59:59.999Z' });
```

### Analytics

```typescript
agg.analytics();
// {
//   total: 42,
//   byLevel: { debug: 10, info: 20, warn: 8, error: 4 },
//   firstTimestamp: '2026-12-20T10:00:00.000Z',
//   lastTimestamp:  '2026-12-20T10:05:30.000Z',
// }
```

### Buffer eviction

`LogAggregator` is a fixed-size circular buffer. Once it reaches `bufferSize` entries the oldest entry is dropped. The default is 1 000 entries.

```typescript
agg.clear();  // reset buffer
```

---

## 3. Log levels

| Level | Numeric order | When to use |
|-------|--------------|-------------|
| `debug` / `DEBUG` | 10 | Fine-grained traces — RPC calls, cache hits, sequence numbers |
| `info` / `INFO` | 20 | Normal lifecycle events — SDK init, payment submitted, invoice created |
| `warn` / `WARN` | 30 | Recoverable issues — retries, minor version mismatches, rate limit warnings |
| `error` / `ERROR` | 40 | Unrecoverable failures — bad sequence, simulation errors, network failures |
| `none` / `NONE` | 50 | Disable all output |

`SdkLogger` accepts both the string form (`'debug'`) and the `LogLevel` enum.

---

## 4. Using both layers together

```typescript
import { SdkLogger, LogAggregator } from '@stellar-split/sdk';

const agg = new LogAggregator(1000);

const logger = new SdkLogger({
  level: 'debug',
  namespace: 'my-app',
  sink: (entry, formatted) => {
    // Forward to console (default behaviour)
    console[entry.levelName.toLowerCase() as 'debug' | 'info' | 'warn' | 'error'](formatted);
    // Also buffer for in-process inspection
    agg.add({
      timestamp: new Date(entry.timestamp).toISOString(),
      level: entry.levelName.toLowerCase() as import('@stellar-split/sdk').LogLevel,
      message: entry.message,
      context: entry.context ?? {},
    });
  },
});

// Later — query errors from the last minute
const recent = agg.filter({
  levels: ['error'],
  since: new Date(Date.now() - 60_000).toISOString(),
});
```

---

## 5. Environment variable configuration

| Variable | Effect |
|----------|--------|
| `SPLIT_SDK_LOG_LEVEL=debug` | Set level to `DEBUG` at startup |
| `SPLIT_SDK_LOG_LEVEL=info` | Set level to `INFO` at startup |
| `SPLIT_SDK_LOG_LEVEL=warn` | Set level to `WARN` at startup |
| `SPLIT_SDK_LOG_LEVEL=error` | Set level to `ERROR` at startup |
| `DEBUG=stellar-split` | Equivalent to `SPLIT_SDK_LOG_LEVEL=debug` |

Environment variables are read once at `SdkLogger` construction time. Calling `setLevel()` afterwards overrides them.
