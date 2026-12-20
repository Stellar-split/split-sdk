# Issue #1446 — Implement Debugging Utilities

## Overview

The SDK ships a set of debugging utilities that cover structured logging, audit trails, anomaly detection, contract storage inspection, and SDK-level debug mode. All are opt-in with zero runtime cost when disabled.

---

## 1. ErrorLogger — Structured logging

**File:** `src/errorLogger.ts`

A multi-level structured logger with pluggable storage sinks, formatters, and child-logger support.

### Quick start

```typescript
import { ErrorLogger, MemoryLogStorage, TextLogFormatter } from '@stellar-split/sdk';

const logger = new ErrorLogger({
  minLevel: 'info',          // suppress debug and trace
  storage: new MemoryLogStorage(5000),   // keep last 5000 entries
  formatter: TextLogFormatter,
});

logger.info('Invoice created', { invoiceId: 'INV-001' });
logger.warn('Payment slow', { durationMs: 4200 });
logger.error('RPC failed', new Error('timeout'), { endpoint: 'https://…' });
```

### Log levels

| Level | Priority | Use for |
|-------|----------|---------|
| `debug` | 0 | Detailed traces for local development |
| `info` | 1 | Normal operational events |
| `warn` | 2 | Recoverable issues worth watching |
| `error` | 3 | Errors that affect a single operation |
| `fatal` | 4 | Errors that require application shutdown |

```typescript
logger.setLevel('debug');   // change minimum level at runtime
logger.getLevel();          // → 'debug'
```

### Storage backends

```typescript
import {
  MemoryLogStorage,
  ConsoleLogStorage,
  MultiLogStorage,
} from '@stellar-split/sdk';

// In-memory ring buffer (default, capped at maxEntries)
const memory = new MemoryLogStorage(1000);

// Write to console; optionally retain last 200 entries in memory too
const console_ = new ConsoleLogStorage(TextLogFormatter, true /* enabled */, true /* retainHistory */);

// Fan-out to both
const multi = new MultiLogStorage([memory, console_]);
```

### Formatters

```typescript
import { TextLogFormatter, JsonLogFormatter } from '@stellar-split/sdk';

// Human-readable: "[2026-12-20T10:00:00.000Z] [ERROR] [traceId] RPC failed (code=SPLIT_001, error="StellarSplitError: …")"
const text = TextLogFormatter(entry);

// Machine-readable JSON (safe for BigInt and circular refs)
const json = JsonLogFormatter(entry);

// Set at runtime
logger.setFormatter(JsonLogFormatter);
```

### Child loggers

Child loggers inherit the parent's level, storage, and formatter while merging in additional context and tags:

```typescript
const paymentLogger = logger.child(
  { module: 'payment', environment: 'prod' },
  ['payments']
);
paymentLogger.info('Payment submitted', { txHash: '0xabc…' });
// Every entry from paymentLogger carries module, environment, and "payments" tag.
```

### Querying logs

```typescript
const entries = logger.getLogs({
  minLevel: 'warn',
  since: Date.now() - 3_600_000,  // last hour
  search: 'timeout',              // substring match in message / error
  tags: ['payments'],
  limit: 50,
  offset: 0,
});
```

### Statistics

```typescript
const stats = logger.getStats();
// {
//   total: 42,
//   byLevel: { debug: 0, info: 30, warn: 8, error: 4, fatal: 0 },
//   oldestTimestamp: 1703059200000,
//   newestTimestamp: 1703062800000,
//   spanMs: 3600000,
// }
```

### Global singleton

```typescript
import { logError, getLogStats, setDefaultErrorLogger } from '@stellar-split/sdk';

// Quick one-liners using the default logger
logError(err, 'Invoice lookup failed', { invoiceId: 'INV-001' });
const stats = getLogStats();

// Replace the default logger application-wide
setDefaultErrorLogger(new ErrorLogger({ minLevel: 'debug' }));
```

---

## 2. AuditLogger — Compliance audit trail

**File:** `src/auditLogger.ts`

Writes structured `AuditEntry` records to a pluggable sink and emits typed lifecycle events.

### Construction

```typescript
import { AuditLogger } from '@stellar-split/sdk';

const auditLogger = new AuditLogger((entry) => {
  // Write entry to your audit store (database, S3, Kafka …)
  auditStore.append(entry);
});
```

### Logging an operation

```typescript
auditLogger.log({
  timestamp: Date.now(),
  method: 'createInvoice',
  params: auditLogger.sanitize({ creator: 'GABC…', token: 'USDC' }),
  success: true,
  durationMs: 48,
});
```

`sanitize()` automatically truncates Stellar `G…` addresses to `GABC…<4chars>` before they reach the sink.

### Logging with XDR decoding

```typescript
// Automatically decode known XDR fields found in entry.params
auditLogger.logAndDecodeXdr({
  timestamp: Date.now(),
  method: 'submitTransaction',
  params: { txXdr: '<base64-encoded-xdr>', invoiceId: 'INV-001' },
  success: true,
  durationMs: 230,
});
// entry.decodedXdr is populated if txXdr decodes successfully

// Or supply the XDR and type explicitly
auditLogger.logWithXdr(entry, txXdr, 'TransactionEnvelope');
```

Supported XDR types: `"TransactionEnvelope"`, `"TransactionResult"`, `"TransactionMeta"`.

### Debug mode

```typescript
auditLogger.setDebugMode(true);   // verbose console.debug output on every log()
auditLogger.isDebugModeEnabled(); // → true

// React to changes
const unsub = auditLogger.onDebugModeChange((event) => {
  // event.type: "debug_mode_enabled" | "debug_mode_disabled"
  console.log(event.type);
});
unsub(); // stop listening
```

### Listening to audit events

```typescript
const unsub = auditLogger.on((event) => {
  // event.type: "audit.log"
  // event.sequence: monotonically increasing
  // event.entry: AuditEntry
  metrics.counter('audit.events').inc();
});
unsub();
auditLogger.off(listener);
```

### Split payment audit trail

```typescript
auditLogger.recordSplitLeg({
  invoiceId: 'INV-001',
  legIndex: 0,
  recipientId: 'GABC…',
  assetCode: 'USDC',
  amount: 50_000_000n,
  operationId: 'op-xyz',
  ledgerSequence: 48123456,
  settledAt: Date.now(),
});

const trail = await auditLogger.exportSplitAuditTrail('INV-001');
// [ { invoiceId, legIndex, recipientId, … }, … ]
```

### Invoice notifications

```typescript
const unsub = auditLogger.subscribeToInvoice({
  id: 'sub-001',
  invoiceId: 'INV-001',
  events: ['invoice_paid', 'invoice_settled'],
  handler: (notification) => {
    console.log(notification.event, notification.data);
  },
});

// Emit from your event pipeline
auditLogger.emitInvoiceNotification({
  invoiceId: 'INV-001',
  event: 'invoice_paid',
  timestamp: Date.now(),
  data: { amount: 100_000_000n },
});

unsub(); // remove subscription
```

### Cross-tenant auditing

```typescript
auditLogger.recordCrossTenantInvoiceAudit({
  ownerTenantId: 'tenant-A',
  actorTenantId: 'tenant-B',
  invoiceId: 'INV-001',
  action: 'settle',
  authorized: true,
  timestamp: Date.now(),
});

const crossEntries = auditLogger.queryCrossTenantInvoiceAudits({
  actorTenantId: 'tenant-B',
  authorized: false,
});
```

### Key-usage auditing

```typescript
auditLogger.recordKeyUsageAudit({
  keyId: 'signing-key-v3',
  action: 'key_access',
  actor: 'payment-service',
  authorized: true,
  timestamp: Date.now(),
  metadata: { reason: 'invoice_signature' },
});

const denials = auditLogger.queryKeyUsageAudits({ authorized: false });
```

---

## 3. DebugController — Level-gated debug logging

**File:** `src/analyticsTracking.ts` (exported as `DebugController`)

Provides structured, level-gated logging and named programmatic breakpoints for SDK internals and application code.

### Construction

```typescript
import { DebugController } from '@stellar-split/sdk';

const dbg = new DebugController({
  level: 'debug',
  logger: (line) => process.stderr.write(line + '\n'),
  breakpoints: ['sequence_conflict'],
  onBreakpoint: (name, ctx) => console.warn('Breakpoint:', name, ctx),
});
```

### Logging

```typescript
dbg.error('RPC unreachable', { endpoint: '…', attempt: 3 });
dbg.warn('Slow response', { durationMs: 4100 });
dbg.info('Invoice fetched', { invoiceId: 'INV-001' });
dbg.debug('Cache miss', { key: 'invoice:INV-001' });
dbg.trace('Entering submitTransaction');

// Generic
dbg.log('info', 'starting batch', { size: 50 });
```

Output format: `[2026-12-20T10:00:00.000Z] [INFO] starting batch {"size":50}`

### Level control

```typescript
dbg.setLevel('warn');      // only warn and error will be emitted
dbg.enable('trace');       // alias for setLevel
dbg.disable();             // equivalent to setLevel('off')
dbg.isEnabled('debug');    // → false when level is 'warn'
dbg.currentLevel;          // → 'warn'
```

### Programmatic breakpoints

```typescript
dbg.addBreakpoint('sequence_conflict');
dbg.addBreakpoint('invoice_expired');

// Place in SDK-internal or application code
if (dbg.breakpoint('sequence_conflict', { accountId, expected, actual })) {
  // Returns true when breakpoint is active and was hit.
  // Logs the hit and calls onBreakpoint.
}

dbg.getBreakpointHits();  // → { sequence_conflict: 3, invoice_expired: 1 }
dbg.removeBreakpoint('invoice_expired');
```

### State inspection

```typescript
dbg.inspect('invoiceState', invoice);
// [DEBUG] inspect invoiceState {"id":"INV-001","status":"Pending",…}
```

### Safe formatting

```typescript
const str = dbg.format({ id: 'INV-001', amount: 100_000_000n });
// → '{"id":"INV-001","amount":"100000000"}' (BigInt serialized as string, circular refs as "[Circular]")
```

---

## 4. AnomalyDetector — Payment stream anomaly detection

**File:** `src/anomalyDetector.ts`

Detects four suspicious payment patterns on a rolling time window.

### Configuration

```typescript
import { AnomalyDetector } from '@stellar-split/sdk';

const detector = new AnomalyDetector({
  windowSeconds: 3600,              // rolling window size
  maxPaymentsPerWindow: 10,         // HIGH_FREQUENCY threshold
  smallPaymentThreshold: 1_000_000n,// SMALL_PAYMENT_SMURFING: payments below this
  smallPaymentCount: 5,             // SMALL_PAYMENT_SMURFING: how many small payments
  maxRapidCycles: 3,                // RAPID_CYCLE: max create→refund loops
  rapidCycleSeconds: 300,           // RAPID_CYCLE: max loop duration
  maxAmountVariance: 0.8,           // HIGH_AMOUNT_VARIANCE: CoV threshold
  sensitivityThreshold: 0.8,        // score above which classifyScore → "alert"
  now: () => Math.floor(Date.now() / 1000),  // injectable clock for tests
});
```

### Recording events

```typescript
detector.recordPayment(payment);            // Payment from src/types.ts
detector.recordInvoiceEvent(contractEvent, creatorAddress);
// Only 'created' and 'refunded' event types are relevant; others are ignored.
```

### Retrieving flags

```typescript
const flags = detector.getFlags('GABC…');
// [
//   {
//     kind: 'HIGH_FREQUENCY',
//     reason: '12 payments in 3600s window (limit: 10)',
//     detectedAt: 1703062800,
//   },
//   …
// ]
```

### Anomaly patterns

| Kind | Trigger condition |
|------|-------------------|
| `HIGH_FREQUENCY` | Payer made ≥ `maxPaymentsPerWindow` payments in the window |
| `SMALL_PAYMENT_SMURFING` | ≥ `smallPaymentCount` payments below `smallPaymentThreshold` stroops |
| `HIGH_AMOUNT_VARIANCE` | Coefficient of variation of payment amounts ≥ `maxAmountVariance` |
| `RAPID_CYCLE` | ≥ `maxRapidCycles` create→refund cycles within `rapidCycleSeconds` |

Flags clear automatically once the contributing events roll outside the window — no manual housekeeping needed.

---

## 5. ContractStorageExporter — Soroban storage inspection

**File:** `src/diagnostics/ContractStorageExporter.ts`

Fetches, serializes, and diffs Soroban contract storage entries for debugging.

### Exporting a snapshot

```typescript
import { ContractStorageExporter } from '@stellar-split/sdk';

const exporter = new ContractStorageExporter({
  rpcUrl: 'https://soroban-testnet.stellar.org',
});

const snapshot = await exporter.export('CCONTRACTID…');
// {
//   contractId: 'CCONTRACTID…',
//   ledger: 48123456,
//   capturedAt: 1703062800000,
//   entries: [
//     { key: { type: 'sym', value: 'admin' }, value: { type: 'address', value: 'GABC…' }, durability: 'persistent' },
//     …
//   ]
// }
```

### Diffing snapshots

```typescript
const before = await exporter.export('CCONTRACTID…');
// … run a transaction …
const after = await exporter.export('CCONTRACTID…');

const diff = ContractStorageExporter.diff(before, after);
// {
//   added: [ … ],
//   removed: [ … ],
//   modified: [ { key: …, before: …, after: … }, … ],
// }
```

### ScVal JSON format

Each storage entry is decoded to a typed `ScValJson` object:

| `type` | `value` | Notes |
|--------|---------|-------|
| `bool` | `true \| false` | |
| `i32` / `u32` | `number` | |
| `i64` / `u64` / `i128` / `u128` | `string` | Decimal string to preserve precision |
| `str` / `sym` | `string` | |
| `address` | `string` | C… / G… StrKey |
| `bytes` | `string` | Hex-encoded |
| `vec` | `ScValJson[]` | |
| `map` | `Array<{ key, value }>` | |
| `void` / `error` | `null` | |

---

## 6. Combining utilities in a debugging session

```typescript
import {
  ErrorLogger, MemoryLogStorage, AuditLogger,
  DebugController, AnomalyDetector,
  ContractStorageExporter,
} from '@stellar-split/sdk';

// Set up loggers
const logs = new MemoryLogStorage(5000);
const logger = new ErrorLogger({ minLevel: 'debug', storage: logs });
const auditLogger = new AuditLogger((entry) => logs.write({
  timestamp: entry.timestamp,
  isoTimestamp: new Date(entry.timestamp).toISOString(),
  level: entry.success ? 'info' : 'error',
  message: `${entry.method} (${entry.durationMs}ms)`,
  context: entry.params,
}));
const dbg = new DebugController({ level: 'trace' });
const detector = new AnomalyDetector();

// Instrument a payment flow
async function debugPayment(params) {
  dbg.debug('pay() called', params);
  const start = Date.now();
  try {
    const result = await client.pay(params);
    auditLogger.log({ timestamp: Date.now(), method: 'pay', params: auditLogger.sanitize(params), success: true, durationMs: Date.now() - start });
    detector.recordPayment(result.payment);
    const flags = detector.getFlags(params.payer);
    if (flags.length) logger.warn('Anomaly flags detected', { payer: params.payer, flags });
    return result;
  } catch (err) {
    logger.error('pay() failed', err, params);
    throw err;
  }
}

// After the session, inspect logs
const errors = logger.getLogs({ minLevel: 'error' });
const stats = logger.getStats();
console.log(stats.byLevel, errors.map(e => e.message));
```
