# Issue #1427 — Network Analytics and Insights

## Overview

The `@stellar-split/sdk` ships a layered analytics and telemetry stack. It is **fully opt-in**: nothing is collected or transmitted unless you explicitly enable it. This document covers every component in that stack, how they fit together, and how to wire them into a production application.

---

## Architecture

```
Application code
      │
      ▼
AnalyticsTracker          ← high-level event + method tracking
      │
      ├─ PrivacyController   ← scrubs addresses, secrets, PII
      └─ AnalyticsCollector  ← accumulates stats in memory
            │
            ├─ MethodMetric (p50/p95/p99 latency per SDK call)
            ├─ CacheMetric  (hit / miss counters)
            └─ BatchMetric  (operation throughput)

StellarSplitTelemetry     ← opt-in module; can POST snapshots to an HTTP endpoint
SdkMetricsCollector       ← label-aware time-series metrics (counter / gauge / timing)
MetricsRegistry           ← low-level Counter / Gauge / Histogram primitives
PaymentAnalyticsEngine    ← domain analytics over Invoice arrays
OtelExporter              ← optional OTLP trace export
```

---

## AnalyticsTracker

**File:** `src/analyticsTracking.ts`

The primary entry point for collecting SDK usage data.

### Construction

```typescript
import { AnalyticsTracker } from '@stellar-split/sdk';

const tracker = new AnalyticsTracker({
  // Strictly opt-in. Nothing is recorded while enabled is false.
  enabled: true,

  privacy: {
    // "anonymized" (default) | "standard" | "strict"
    level: 'anonymized',
    anonymizeAddresses: true,   // mask G... Stellar public keys
    stripSecrets: true,         // redact S... secret keys
    allowPII: false,            // block ip, email, phone, etc.
    respectDoNotTrack: true,    // honour browser / env DO_NOT_TRACK=1
  },

  // Optional remote reporting endpoint
  endpoint: 'https://analytics.example.com/ingest',
  flushIntervalMs: 60_000,   // auto-flush every 60 s (0 = manual only)

  maxQueueSize: 1000,         // cap on buffered raw events

  // Callback invoked whenever a report is generated / flushed
  onReport: (report) => console.log('analytics report', report.totalEvents),

  debug: { level: 'info' },
});
```

### Tracking events

```typescript
tracker.trackEvent({
  name: 'invoice_viewed',
  category: 'ui',
  properties: { invoiceId: 'INV-001', userAddress: 'GABC...' },
  // userAddress is anonymized automatically by PrivacyController
});
```

### Timing SDK methods

```typescript
// Wraps an async function and records its latency and success/failure.
const result = await tracker.timeMethod('getInvoice', () =>
  client.getInvoice('INV-001')
);
```

### Wrapping an entire client

```typescript
import { wrapClientWithAnalytics } from '@stellar-split/sdk';

const trackedClient = wrapClientWithAnalytics(client, tracker);
// Every method call on trackedClient is now timed and recorded automatically.
const invoice = await trackedClient.getInvoice('INV-001');
```

### Cache and batch metrics

```typescript
// Call these in your cache layer
tracker.recordCacheHit();
tracker.recordCacheMiss();

// Call after each batch operation
tracker.recordBatch(
  /* operationCount */ 10,
  /* itemCount      */ 150,
  /* durationMs     */ 320,
  /* failed         */ false,
);
```

### Retrieving a report

```typescript
const report = tracker.getReport();
// {
//   generatedAt: number,
//   periodMs: number,
//   privacyLevel: 'anonymized',
//   totalEvents: 42,
//   totalMethodCalls: 18,
//   overallErrorRate: 0.05,
//   methods: { getInvoice: { calls: 12, errorRate: 0, p95DurationMs: 84 }, … },
//   eventsByCategory: { ui: 20, errors: 2, general: 20 },
//   metrics: { error_count: 1 },
//   events: [ … ],
// }
```

### Flushing to a remote endpoint

```typescript
// Manual flush — returns the report that was sent (or null if inactive).
const report = await tracker.flush();
```

### Opt-out / opt-in

```typescript
tracker.optOut();  // permanently disables this instance and clears buffered data
tracker.optIn();   // re-enables after an optOut
tracker.isOptedOut(); // → boolean
```

---

## AnalyticsReport type reference

| Field | Type | Description |
|-------|------|-------------|
| `generatedAt` | `number` | Unix ms timestamp |
| `periodMs` | `number` | ms since last reset |
| `privacyLevel` | `PrivacyLevel` | `"anonymized"` \| `"standard"` \| `"strict"` |
| `totalEvents` | `number` | Raw event count in buffer |
| `totalMethodCalls` | `number` | Sum of all recorded method invocations |
| `overallErrorRate` | `number` | `totalErrors / totalMethodCalls` |
| `methods` | `Record<string, MethodMetric>` | Per-method stats (see below) |
| `eventsByCategory` | `Record<string, number>` | Event count per category string |
| `metrics` | `Record<string, number>` | Arbitrary counters via `recordMetric()` |
| `events` | `AnalyticsEvent[]` | Buffered (and sanitized) raw events |

**MethodMetric** fields: `calls`, `errors`, `errorRate`, `avgDurationMs`, `minDurationMs`, `maxDurationMs`, `p50DurationMs`, `p95DurationMs`, `p99DurationMs`.

---

## StellarSplitTelemetry

**File:** `src/telemetryModule.ts`

A focused opt-in module for per-method call counts and latency percentiles with optional HTTP flush.

```typescript
import { StellarSplitTelemetry, withTelemetry } from '@stellar-split/sdk/telemetry';

const tel = new StellarSplitTelemetry({
  enabled: true,
  flushIntervalMs: 30_000,
  endpoint: 'https://telemetry.example.com/metrics',
});

// Record a single invocation manually
tel.record('createInvoice', 142 /* ms */, true /* success */);

// Or wrap an async function
const trackedCreate = withTelemetry(tel, 'createInvoice', (params) =>
  client.createInvoice(params)
);
await trackedCreate({ recipients: [ … ] });

// Snapshot
const snapshot = tel.getMetrics();
// {
//   methods: {
//     createInvoice: { callCount: 1, errorCount: 0, p50LatencyMs: 142, p95LatencyMs: 142, p99LatencyMs: 142 }
//   },
//   startedAt: 1703062800000,
//   snapshotAt: 1703062942000,
// }

tel.resetMetrics();
await tel.flush();  // POST snapshot immediately
tel.destroy();      // stop flush timer (call in test teardown)
```

---

## SdkMetricsCollector

**File:** `src/metricsCollection.ts`

Label-aware time-series metrics with p50/p95 percentile reporting.

```typescript
import { SdkMetricsCollector } from '@stellar-split/sdk';

const collector = new SdkMetricsCollector({ enabled: true });

// Counter
collector.increment('payments.sent');
collector.increment('payments.sent', 5, { token: 'USDC' });

// Gauge
collector.gauge('queue.depth', 42);

// Timing
collector.timing('rpc.getAccount', 85);

// Timer helper
const done = collector.startTimer('rpc.createInvoice', { env: 'prod' });
// ... do work ...
const durationMs = done();  // records elapsed time, returns ms

// Report
const report = collector.report();
// report.insights: [
//   "rpc.createInvoice: p50 92.0ms, p95 140.0ms over 50 samples — stable latency profile",
//   "payments.sent: 23 events recorded across 10 observations",
// ]
```

---

## MetricsRegistry

**File:** `src/metrics.ts`

Low-level, dependency-free Counter / Gauge / Histogram primitives.

```typescript
import { metrics } from '@stellar-split/sdk';  // shared singleton

metrics.counter('invoices.created').inc();
metrics.gauge('active_sessions').set(14);
metrics.histogram('response_time_ms').observe(45);

const exported = metrics.export();
// { timestamp: "2026-12-20T…", metrics: [ … ] }

const analysis = metrics.analyze();
// { totalMetrics: 3, counters: 1, gauges: 1, histograms: 1, summary: [ … ] }
```

Create an isolated registry for testing:

```typescript
import { MetricsRegistry } from '@stellar-split/sdk';
const reg = new MetricsRegistry();
```

---

## PaymentAnalyticsEngine

**File:** `src/paymentAnalytics.ts`

Domain-level analytics over `Invoice` arrays.

```typescript
import { PaymentAnalyticsEngine } from '@stellar-split/sdk';

const engine = new PaymentAnalyticsEngine();

// Aggregate summary
const summary = engine.aggregate(invoices, {
  token: 'USDC',
  startDate: Date.now() - 7 * 86_400_000,
});
// summary.fundingRatePercent, summary.totalPayments,
// summary.statusBreakdown, summary.timingMetrics.onTimeRate …

// Payer cohort
const cohort = engine.aggregatePayers(invoices, /* topN */ 10);

// Time-series
const series = engine.aggregateTimeSeries(invoices, { interval: 'day' });

// Invoice health
const perf = engine.analyzeInvoicePerformance(invoices);
// perf[i].health: "completed" | "on-track" | "at-risk" | "overdue"

// Full report + dashboard
const report = engine.generateReport(invoices);
const dashboard = engine.buildDashboard(report);
// dashboard.volumeTrend, .statusDistribution, .tokenDistribution, .payerLeaderboard

// ASCII visualizations
console.log(engine.renderVolumeChart(series));
console.log(engine.renderPayerLeaderboard(cohort));
```

---

## OpenTelemetry integration

**File:** `src/telemetry/OtelExporter.ts`

Enable OTLP trace export by setting `otel.enabled` in `StellarSplitClientConfig`:

```typescript
const client = new StellarSplitClient({
  rpcUrl: '…',
  otel: {
    enabled: true,
    serviceName: 'my-app',
    exporterUrl: 'http://otel-collector:4318/v1/traces',
  },
});
```

When enabled, every SDK method call produces an OTLP span. If the host application has a global `TracerProvider` registered via `@opentelemetry/api`, spans flow through that pipeline automatically. The `exporterUrl` additionally POSTs each span directly to your collector as a JSON OTLP payload — useful when you don't have a full OTel SDK set up.

Consumers who leave `otel.enabled: false` (the default) pay **zero overhead** — no span objects are created and the `@opentelemetry/api` package does not need to be installed.

---

## Privacy controls reference

| Level | Addresses | Secret keys | PII fields | Custom properties |
|-------|-----------|-------------|------------|-------------------|
| `strict` | `[REDACTED_ADDRESS]` | `[REDACTED_SECRET]` | `[REDACTED_PII]` | `{}` |
| `anonymized` | `GABC...a1b2c3d4...WXYZ` (hash pseudonym) | `[REDACTED_SECRET]` | `[REDACTED_PII]` | sanitized |
| `standard` | kept as-is | `[REDACTED_SECRET]` | kept | kept |

PII keys that are automatically scrubbed: `ip`, `email`, `phone`, `ssn`, `password`, `secret`, `privateKey`, `authorization`, `token`.

---

## DebugController

The `DebugController` class (embedded in `src/analyticsTracking.ts`) provides structured, level-gated logging and programmatic breakpoints for SDK internals.

```typescript
import { DebugController } from '@stellar-split/sdk';

const dbg = new DebugController({
  level: 'debug',
  logger: (line) => myLogger.write(line),
  breakpoints: ['invoice_created'],
  onBreakpoint: (name, ctx) => console.warn('BP hit', name, ctx),
});

dbg.info('payment processed', { invoiceId: 'INV-001' });
dbg.debug('fetched account', { address: 'GABC…' });

// Programmatic breakpoints
dbg.addBreakpoint('sequence_conflict');
dbg.breakpoint('sequence_conflict', { accountId: 'GABC…' });
// → logs "[2026-12-20T…] [DEBUG] breakpoint hit: sequence_conflict" and calls onBreakpoint

dbg.getBreakpointHits();  // → { sequence_conflict: 1 }
dbg.inspect('invoiceState', invoiceObject);
```

**Log levels** (in severity order): `off` → `trace` → `debug` → `info` → `warn` → `error`.

---

## Anomaly detection

**File:** `src/anomalyDetector.ts`

Monitors payment streams for suspicious patterns in a sliding time window.

```typescript
import { AnomalyDetector } from '@stellar-split/sdk';

const detector = new AnomalyDetector({
  windowSeconds: 3600,
  maxPaymentsPerWindow: 10,
  smallPaymentThreshold: 1_000_000n,  // 0.1 USDC
  smallPaymentCount: 5,
  maxRapidCycles: 3,
  rapidCycleSeconds: 300,
  maxAmountVariance: 0.8,
  sensitivityThreshold: 0.8,
});

detector.recordPayment(payment);
detector.recordInvoiceEvent(contractEvent, creatorAddress);

const flags = detector.getFlags('GABC…');
// flags[0].kind: "HIGH_FREQUENCY" | "SMALL_PAYMENT_SMURFING" | "HIGH_AMOUNT_VARIANCE" | "RAPID_CYCLE"
// flags[0].reason: human-readable explanation
```

---

## Putting it all together

```typescript
import {
  AnalyticsTracker,
  wrapClientWithAnalytics,
  StellarSplitTelemetry,
  withTelemetry,
  PaymentAnalyticsEngine,
  AnomalyDetector,
  metrics,
} from '@stellar-split/sdk';

// 1. Analytics tracker
const tracker = new AnalyticsTracker({ enabled: true, flushIntervalMs: 60_000 });

// 2. Wrap the client so every method is timed
const trackedClient = wrapClientWithAnalytics(client, tracker);

// 3. Low-level telemetry for dashboards
const tel = new StellarSplitTelemetry({ enabled: true });
const pay = withTelemetry(tel, 'pay', (params) => trackedClient.pay(params));

// 4. Domain analytics
const engine = new PaymentAnalyticsEngine({ tracker, metrics: metrics });

// 5. Anomaly detection
const detector = new AnomalyDetector();

// In a payment handler:
async function handlePayment(params) {
  const result = await pay(params);
  detector.recordPayment(result.payment);
  const flags = detector.getFlags(result.payment.payer);
  if (flags.length) console.warn('anomaly flags', flags);
  return result;
}

// Periodic reporting
setInterval(async () => {
  const report = tracker.getReport();
  const snap   = tel.getMetrics();
  const domainReport = engine.generateReport(await trackedClient.listInvoices());
  console.log({ report, snap, domainReport });
}, 300_000);
```
