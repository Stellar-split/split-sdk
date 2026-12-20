# Issue #1449 — Add SDK Extension Mechanism

## Overview

The SDK exposes three extension points that compose cleanly:

| Component | File | Purpose |
|-----------|------|---------|
| `PluginRegistry` / `SdkPlugin` | `src/plugin.ts` | Method-level before/after/error hooks + client event subscriptions |
| `SdkMiddlewareChain` | `src/sdkMiddleware.ts` | Generic async middleware pipeline with per-middleware stats |
| `InterceptorChain` | `src/requestInterceptors.ts` | Ordered, ejectable RPC request/response interceptors |
| `interceptors.ts` | `src/interceptors.ts` | Lightweight global request/response interceptor lists |

---

## 1. Plugin system

**File:** `src/plugin.ts`

Plugins sit closest to the SDK's public methods (`createInvoice`, `pay`). They receive typed arguments and return values, making them well-suited for logging, metrics, caching, and request transformation.

### Implementing a plugin

```typescript
import type { SdkPlugin } from '@stellar-split/sdk';

const auditPlugin: SdkPlugin = {
  name: 'AuditPlugin',

  install(client) {
    // Subscribe to SDK-level events
    client.on('invoiceCreated', (payload) => {
      auditLog.write('invoice.created', payload);
    });
  },

  beforeCall(method, args) {
    // Mutate or validate args before the method runs
    console.log(`→ ${method}`, args);
    return args;
  },

  afterCall(method, result) {
    // Mutate or observe the result after success
    console.log(`← ${method}`, result);
    return result;
  },

  onError(method, err) {
    // Observe errors (called in reverse registration order)
    errorTracker.capture(method, err);
  },

  uninstall() {
    // Clean up resources when the plugin is removed
  },
};
```

### Registering plugins

```typescript
import { PluginRegistry } from '@stellar-split/sdk';

const registry = new PluginRegistry();
registry.setClientContext(client);  // wire up event subscriptions

registry.use(auditPlugin);
registry.use(auditPlugin, { env: 'production' });  // pass options to install()

registry.getPlugins();   // → ['AuditPlugin']
registry.removePlugin('AuditPlugin');  // calls uninstall()
```

Registering the same plugin name twice throws `PluginAlreadyRegisteredError`.

### Execution order

| Hook | Order |
|------|-------|
| `beforeCall` | Registration order (first registered runs first) |
| `afterCall` | Reverse registration order (last registered runs first) |
| `onError` | Reverse registration order |

### Built-in plugins

```typescript
import { LoggingPlugin, MetricsPlugin } from '@stellar-split/sdk';

// LoggingPlugin — logs every call, result, and error via console.debug
registry.use(LoggingPlugin);

// MetricsPlugin — counts successful calls per method
const metrics = new MetricsPlugin();
registry.use(metrics);

// Later:
metrics.getMetrics();   // → { createInvoice: 12, pay: 8 }
metrics.resetMetrics();
```

### Composing plugins

Merge several plugins into one composite plugin to register them as a unit:

```typescript
import { composePlugins } from '@stellar-split/sdk';

const observabilityPlugin = composePlugins('observability', [
  LoggingPlugin,
  new MetricsPlugin(),
  auditPlugin,
]);

registry.use(observabilityPlugin);
```

---

## 2. Middleware chain

**File:** `src/sdkMiddleware.ts`

The middleware chain wraps entire SDK operations — not just typed methods — making it suitable for cross-cutting concerns like authentication, tracing, and retry logic.

### Adding middleware

```typescript
import { SdkMiddlewareChain } from '@stellar-split/sdk';
import type { SdkContext, SdkNext } from '@stellar-split/sdk';

const chain = new SdkMiddlewareChain();

// Inline function middleware
chain.use('auth', async (ctx: SdkContext, next: SdkNext) => {
  ctx.headers = { Authorization: `Bearer ${getToken()}` };
  return next();
});

// Timing middleware
chain.use('timing', async (ctx, next) => {
  const start = Date.now();
  const result = await next();
  console.log(`${ctx.operation} took ${Date.now() - start}ms`);
  return result;
});
```

### Plugin shorthand

```typescript
import type { SdkMiddlewarePlugin } from '@stellar-split/sdk';

const retryPlugin: SdkMiddlewarePlugin = {
  name: 'retry',
  middleware: async (ctx, next) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await next(); }
      catch (err) {
        if (attempt === 2) throw err;
        await sleep(200 * 2 ** attempt);
      }
    }
  },
};

chain.plugin(retryPlugin);
```

### Lifecycle hooks shorthand

```typescript
chain.hooks('logging', {
  before: (ctx) => console.log(`→ ${ctx.operation}`, ctx.params),
  after:  (ctx) => console.log(`← ${ctx.operation}`, ctx.result),
});
```

### Running the chain

```typescript
const result = await chain.run(
  { operation: 'createInvoice', params: invoiceParams },
  async (ctx) => {
    // The actual SDK operation
    return client.createInvoice(ctx.params as CreateInvoiceParams);
  },
);
```

### Per-middleware statistics

```typescript
chain.stats();
// {
//   auth:    { calls: 10, errors: 0, totalMs: 15 },
//   timing:  { calls: 10, errors: 0, totalMs: 14 },
//   retry:   { calls: 10, errors: 1, totalMs: 620 },
//   logging: { calls: 10, errors: 0, totalMs: 2 },
// }
```

---

## 3. Interceptor chain

**File:** `src/requestInterceptors.ts`

Interceptors operate at the RPC transport layer, below the plugin system. Each interceptor has a numeric `order` and a unique `id`, and can be ejected by id at any time.

### Adding interceptors

```typescript
import { InterceptorChain } from '@stellar-split/sdk';

const chain = new InterceptorChain();

// Request interceptor — mutate headers, inject auth, compress body
const authId = chain.useRequest(
  async (req) => ({
    ...req,
    headers: { ...req.headers, Authorization: `Bearer ${getToken()}` },
  }),
  { id: 'auth', order: 10 },
);

// Response interceptor — log duration, parse errors, transform results
const logId = chain.useResponse(
  async (res) => {
    console.log(`${res.method} completed in ${res.durationMs}ms`);
    return res;
  },
  { id: 'response-logger', order: 0 },
);
```

### Execution order

Interceptors run in ascending `order`. Ties preserve insertion order. Request and response interceptors are independent queues.

```typescript
chain.useRequest(fn, { order: 20 });  // runs after order:10
chain.useRequest(fn, { order: 5  });  // runs before order:10
```

### Ejecting interceptors

```typescript
chain.eject('auth');   // → true  (removed)
chain.eject('ghost');  // → false (not found)
```

### Running the chain

```typescript
// Before an RPC call
const finalReq = await chain.runRequest({
  method: 'getInvoice',
  params: ['INV-001'],
  headers: {},
});

// After an RPC call
const finalRes = await chain.runResponse({
  method: 'getInvoice',
  result: invoice,
  durationMs: 42,
});
```

### Tracking

```typescript
chain.list();
// [
//   { id: 'auth',            kind: 'request',  order: 10, invocations: 5, failures: 0 },
//   { id: 'response-logger', kind: 'response', order: 0,  invocations: 5, failures: 0 },
// ]

chain.clear();  // remove all interceptors
```

### InterceptorError

When an interceptor throws, the chain wraps the cause in an `InterceptorError`:

```typescript
import { InterceptorError } from '@stellar-split/sdk';

try {
  await chain.runRequest(req);
} catch (err) {
  if (err instanceof InterceptorError) {
    console.error(`Interceptor "${err.interceptorId}" failed:`, err.cause);
  }
}
```

---

## 4. Global interceptors (lightweight)

**File:** `src/interceptors.ts`

A module-level alternative when you do not need per-instance state or ejection:

```typescript
import {
  addRequestInterceptor,
  addResponseInterceptor,
  runRequestInterceptors,
  runResponseInterceptors,
} from '@stellar-split/sdk';

addRequestInterceptor(async (req) => ({
  ...req,
  headers: { ...req.headers, 'X-Trace-Id': generateTraceId() },
}));

addResponseInterceptor(async (res) => {
  metrics.histogram('rpc.duration', res.durationMs, { method: res.method });
  return res;
});

// Execute the chain around an RPC call
const req  = await runRequestInterceptors({ method: 'pay', params: [payParams] });
const res  = await runResponseInterceptors({ method: 'pay', result, durationMs });
```

---

## 5. Choosing an extension point

```
Need typed before/after hooks on createInvoice / pay?
  → SdkPlugin (src/plugin.ts)

Need to wrap any operation with auth, retry, or tracing?
  → SdkMiddlewareChain (src/sdkMiddleware.ts)

Need to mutate RPC requests/responses with ordering + ejection?
  → InterceptorChain (src/requestInterceptors.ts)

Need a quick global hook without instance management?
  → addRequestInterceptor / addResponseInterceptor (src/interceptors.ts)
```

---

## 6. Combining all three layers

```typescript
import {
  PluginRegistry,
  SdkMiddlewareChain,
  InterceptorChain,
  LoggingPlugin,
  MetricsPlugin,
} from '@stellar-split/sdk';

// Layer 1 — RPC transport
const interceptors = new InterceptorChain();
interceptors.useRequest(authInterceptor, { id: 'auth', order: 0 });
interceptors.useResponse(tracingInterceptor, { id: 'trace', order: 0 });

// Layer 2 — Middleware pipeline
const middleware = new SdkMiddlewareChain();
middleware.use('retry', retryMiddleware);
middleware.hooks('timing', { before: startTimer, after: stopTimer });

// Layer 3 — Method plugins
const plugins = new PluginRegistry();
plugins.use(LoggingPlugin);
plugins.use(new MetricsPlugin());

// All three layers compose independently and can be enabled/disabled without
// affecting each other.
```
