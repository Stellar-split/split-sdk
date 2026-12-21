# Issue #1450 — Implement SDK Configuration Management

## Overview

The SDK separates configuration into two concerns:

| Component | File | Purpose |
|-----------|------|---------|
| `ConfigManager` | `src/configManager.ts` | Layered config loading: objects, async loaders, environment variables, per-environment overrides |
| `config.ts` | `src/config.ts` | Network presets, security config resolution, and client config defaults |
| `configValidator.ts` | `src/configValidator.ts` | Validation and strict-mode enforcement for `StellarSplitClientConfig` |

---

## 1. ConfigManager — layered configuration

**File:** `src/configManager.ts`

### Construction

```typescript
import { ConfigManager } from '@stellar-split/sdk';

const manager = new ConfigManager('production');
//                                 ↑ active environment (default: 'default')
```

### Loading sources

Sources are merged in load order. Later loads override earlier ones using a deep-merge strategy — plain objects are merged recursively, all other types are replaced.

```typescript
// Load a plain object
await manager.load({ rpcUrl: 'https://horizon.stellar.org', timeout: 10_000 }, 'defaults');

// Load from an async function (e.g. fetch remote config)
await manager.load(async () => {
  const res = await fetch('https://config.example.com/sdk.json');
  return res.json();
}, 'remote');

// Load from environment variables with a prefix
// SPLIT_RPC_URL   → rpcUrl
// SPLIT_TIMEOUT   → timeout
// SPLIT_API_KEY   → apiKey
manager.loadEnvVars('SPLIT_');
```

### Per-environment overrides

Define environment-specific overrides that are layered on top of the base config when that environment is active:

```typescript
manager.defineEnvironment('staging', {
  rpcUrl: 'https://horizon-testnet.stellar.org',
  timeout: 5_000,
});

manager.defineEnvironment('production', {
  rpcUrl: 'https://horizon.stellar.org',
  timeout: 15_000,
});

// Switch active environment at runtime
manager.setEnvironment('staging');
manager.getEnvironment();  // → 'staging'

// Effective config: base merged with staging overrides
const config = manager.get();
```

### Change history

```typescript
manager.getHistory();
// [
//   { source: 'defaults', at: 1735000000000 },
//   { source: 'remote',   at: 1735000001000 },
//   { source: 'env:SPLIT_', at: 1735000002000 },
// ]
```

### deepMerge utility

`deepMerge` is also exported for use outside `ConfigManager`:

```typescript
import { deepMerge } from '@stellar-split/sdk';

const base     = { a: 1, nested: { b: 2, c: 3 } };
const override = { nested: { b: 99 }, d: 4 };

deepMerge(base, override);
// → { a: 1, nested: { b: 99, c: 3 }, d: 4 }
```

Arrays and primitives are replaced, not merged. `undefined` values in the override are ignored.

---

## 2. Network presets

**File:** `src/config.ts`

Three built-in network presets remove the need to hard-code network passphrase or Horizon URL:

```typescript
import { getNetworkPreset, NetworkEnvironment } from '@stellar-split/sdk';

const mainnet  = getNetworkPreset(NetworkEnvironment.MAINNET);
const testnet  = getNetworkPreset(NetworkEnvironment.TESTNET);
const futurenet = getNetworkPreset(NetworkEnvironment.FUTURENET);

// Each preset exposes:
// {
//   networkPassphrase: string,
//   horizonUrl: string,
//   sorobanRpcUrl: string,
// }
```

`detectNetworkEnvironment(passphrase)` maps a network passphrase back to its `NetworkEnvironment` value, returning `NetworkEnvironment.CUSTOM` for unrecognised passphrases.

---

## 3. Security configuration

**File:** `src/config.ts`

Security settings are resolved from partial user input against safe defaults. Each `resolve*` function fills in defaults and validates constraints.

### Sanitization

```typescript
import { resolveSanitizationConfig } from '@stellar-split/sdk';

const san = resolveSanitizationConfig({
  maxStringLength: 2048,
  stripHtml: true,
});
// All unspecified fields filled from safe defaults.
```

### Rate limiting

```typescript
import { resolveRateLimitConfig } from '@stellar-split/sdk';

const rl = resolveRateLimitConfig({
  requestsPerSecond: 20,
  burstMultiplier: 2,
});
```

### CSRF protection

```typescript
import { resolveCsrfConfig } from '@stellar-split/sdk';

const csrf = resolveCsrfConfig({
  enabled: true,
  headerName: 'X-CSRF-Token',
});
```

### Key-store configuration

```typescript
import { resolveKeyStoreConfig } from '@stellar-split/sdk';

const keyStore = resolveKeyStoreConfig({
  backend: 'memory',   // 'memory' | 'keychain' | 'vault'
  ttlMs: 3_600_000,
});
```

### Full security config

```typescript
import { resolveSecurityConfig } from '@stellar-split/sdk';

const security = resolveSecurityConfig({
  sanitization: { maxStringLength: 1024 },
  rateLimit: { requestsPerSecond: 10 },
  csrf: { enabled: false },
  keyStore: { backend: 'keychain' },
});
```

---

## 4. Client config validation

**File:** `src/configValidator.ts`

### Standard validation

```typescript
import { validateClientConfig } from '@stellar-split/sdk';

const result = validateClientConfig({
  rpcUrl: 'https://horizon.stellar.org',
  contractId: 'CCONTRACT...',
  networkPassphrase: 'Public Global Stellar Network ; September 2015',
});
// { valid: true, errors: [] }

const bad = validateClientConfig({ rpcUrl: '' });
// { valid: false, errors: [{ field: 'rpcUrl', message: 'rpcUrl is required' }, ...] }
```

### Throwing variants

```typescript
import { validateOrThrow, validateConfig } from '@stellar-split/sdk';

// Throws InvalidConfigError listing all validation failures
validateOrThrow(config);

// Throws ConfigurationError on first failure
validateConfig(config);
```

### Strict mode

Strict validation also rejects unknown keys, guarding against typos in config objects:

```typescript
import { validateConfigStrict } from '@stellar-split/sdk';

validateConfigStrict({
  rpcUrl: 'https://...',
  contractId: 'CCONTRACT...',
  networkPassphrase: '...',
  typoKey: 'oops',  // → throws UnknownConfigKeyError(['typoKey'])
});
```

### Error types

| Class | Thrown when |
|-------|-------------|
| `InvalidConfigError` | One or more validation rules fail (thrown by `validateOrThrow`) |
| `ConfigurationError` | First failing field (thrown by `validateConfig`) |
| `UnknownConfigKeyError` | Config object contains keys not in the known schema (strict mode only) |

---

## 5. Typical setup pattern

```typescript
import {
  ConfigManager,
  getNetworkPreset,
  NetworkEnvironment,
  validateOrThrow,
  resolveSecurityConfig,
  StellarSplitClient,
} from '@stellar-split/sdk';

// 1. Build layered config
const manager = new ConfigManager(process.env.APP_ENV ?? 'production');

await manager.load(
  getNetworkPreset(NetworkEnvironment.MAINNET),
  'network-preset',
);

await manager.load(
  async () => fetchRemoteConfig(),
  'remote',
);

manager.loadEnvVars('SPLIT_');

// 2. Resolve and validate
const rawConfig = manager.get();
validateOrThrow(rawConfig);

// 3. Construct the client
const client = new StellarSplitClient({
  ...rawConfig,
  security: resolveSecurityConfig(rawConfig.security ?? {}),
});
```
