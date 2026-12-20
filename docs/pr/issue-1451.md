# Issue #1451 — Add SDK Versioning and Compatibility

## Overview

The SDK provides three cooperating versioning subsystems:

| Component | File | Purpose |
|-----------|------|---------|
| `versionManager.ts` | `src/versionManager.ts` | Semver parsing, comparison, compatibility matrix, deprecation notices, and state migrations |
| `version.ts` | `src/version.ts` | On-chain version negotiation with the deployed Soroban contract |
| `deprecation.ts` | `src/deprecation.ts` | One-shot deprecation warning wrapper for exported functions |
| `compat.ts` | `src/compat.ts` | Backwards-compatible client shims for renamed methods |

---

## 1. Semver utilities

**File:** `src/versionManager.ts`

### Parsing and formatting

```typescript
import { parseVersion, formatVersion } from '@stellar-split/sdk';

const v = parseVersion('2.1.0-beta.1');
// { major: 2, minor: 1, patch: 0, prerelease: 'beta.1' }

formatVersion({ major: 2, minor: 1, patch: 0 });
// → '2.1.0'
```

Both functions throw `Error` for strings that do not conform to `MAJOR.MINOR.PATCH[-prerelease]`.

### Comparing versions

```typescript
import { compareVersions } from '@stellar-split/sdk';

compareVersions('2.0.0', '1.9.9');  // → positive  (2.0.0 > 1.9.9)
compareVersions('1.0.0', '1.0.0');  // → 0
compareVersions('1.0.0-beta', '1.0.0');  // → negative (prerelease < release)
```

---

## 2. Runtime version check

```typescript
import { checkVersion } from '@stellar-split/sdk';

const result = checkVersion('1.9.0', '2.0.0');
// {
//   compatible: false,
//   current:  '1.9.0',
//   required: '2.0.0',
//   reason:   'SDK version 1.9.0 is below required 2.0.0',
// }

const ok = checkVersion('2.1.0', '2.0.0');
// { compatible: true, current: '2.1.0', required: '2.0.0' }
```

Use `checkVersion` at application startup to guard against stale SDK installs before making any network calls.

---

## 3. Compatibility matrix

**File:** `src/versionManager.ts`

The exported `COMPATIBILITY_MATRIX` maps version identifiers to `CompatibilityEntry` objects that describe minimum/maximum version bounds and peer requirements.

```typescript
import { COMPATIBILITY_MATRIX, isFeatureSupported } from '@stellar-split/sdk';

// Check whether a named feature is available in the running SDK version
isFeatureSupported('2.0.0', '2.1.0');  // → true
isFeatureSupported('1.0.0', '2.0.0');  // → false (below minVersion)
```

### Extending the matrix at runtime

```typescript
import { COMPATIBILITY_MATRIX } from '@stellar-split/sdk';

// Register support for a custom feature
COMPATIBILITY_MATRIX['myFeature'] = {
  minVersion: '2.1.0',
  peers: ['node>=18'],
};
```

---

## 4. Deprecation notices

```typescript
import { getDeprecationNotices, DEPRECATIONS } from '@stellar-split/sdk';

// Active deprecations for SDK version 1.1.0
const notices = getDeprecationNotices('1.1.0');
// [
//   {
//     feature: 'legacyClient',
//     deprecatedIn: '1.1.0',
//     removedIn: '2.0.0',
//     message: 'legacyClient is deprecated and will be removed in 2.0.0.',
//     replacement: 'createClient',
//   }
// ]
```

A notice is returned when `version >= deprecatedIn` **and** `version < removedIn`. Once `removedIn` is reached the feature is gone and the notice no longer appears.

---

## 5. State migrations

Apply a chain of migrations to move persisted SDK state from one version to another:

```typescript
import { migrate } from '@stellar-split/sdk';
import type { Migration } from '@stellar-split/sdk';

const migrations: Migration[] = [
  {
    from: '1.0.0',
    to:   '1.1.0',
    description: 'Rename invoiceId → id',
    apply: (state) => {
      const { invoiceId, ...rest } = state;
      return { ...rest, id: invoiceId };
    },
  },
  {
    from: '1.1.0',
    to:   '2.0.0',
    description: 'Flatten nested config',
    apply: (state) => ({
      ...state,
      rpcUrl: (state.config as { rpcUrl: string }).rpcUrl,
      config: undefined,
    }),
  },
];

const updated = migrate(savedState, '1.0.0', '2.0.0', migrations);
```

`migrate` selects only the migrations whose `from` falls at or after the starting version and whose `to` falls at or before the target, then applies them in ascending order.

---

## 6. VersionTracker

Track version transitions in long-running processes:

```typescript
import { VersionTracker } from '@stellar-split/sdk';

const tracker = new VersionTracker('1.0.0');

tracker.update('1.1.0');
tracker.update('2.0.0');

tracker.version;      // → '2.0.0'
tracker.transitions;
// [
//   { from: '1.0.0', to: '1.1.0', at: 1735000000000 },
//   { from: '1.1.0', to: '2.0.0', at: 1735000001000 },
// ]
```

---

## 7. On-chain version negotiation

**File:** `src/version.ts`

Before executing any contract calls you can verify that the deployed Soroban contract's ABI matches the SDK's expectation:

```typescript
import { negotiateVersion, SDK_CONTRACT_VERSION } from '@stellar-split/sdk';

const info = await negotiateVersion(config);
// {
//   contractVersion: '1.0.3',
//   sdkVersion:      '1.0.0',    // SDK_CONTRACT_VERSION constant
//   compatible:      true,
// }

if (!info.compatible) {
  throw new Error(
    `Contract version ${info.contractVersion} is incompatible with SDK ${info.sdkVersion}`
  );
}
```

Compatibility rules:
- `compatible: true` — major versions match.
- `compatible: false` — major versions differ (breaking ABI change).
- Minor version mismatch logs a `console.warn` but does not fail.

---

## 8. `deprecated()` wrapper

**File:** `src/deprecation.ts`

Wrap any exported function to emit a one-time `console.warn` on its first call:

```typescript
import { deprecated } from '@stellar-split/sdk';

export const legacyCreateBill = deprecated(
  'createBill',
  { removedInVersion: '3.0.0', alternative: 'createInvoice' },
  createInvoice,
);
```

The warning fires at most once per method name per process lifetime. Call `resetDeprecationWarnings()` in tests to reset the seen-set between cases.

---

## 9. Backwards-compatible client (`CompatClient`)

**File:** `src/compat.ts`

`createCompatClient` returns a standard `StellarSplitClient` augmented with renamed-method shims. Each shim logs a migration warning and delegates to the current API:

```typescript
import { createCompatClient } from '@stellar-split/sdk';

const client = createCompatClient(config);

// Deprecated — logs a warning, then calls createInvoice internally
await client.createBill({ ... });

// Deprecated — logs a warning, then calls pay internally
await client.sendPayment({ ... });
```

| Deprecated method | Current replacement |
|------------------|---------------------|
| `createBill`     | `createInvoice`     |
| `sendPayment`    | `pay`               |

Use `createCompatClient` only during a migration window. Switch to the standard `StellarSplitClient` once all call sites are updated.

---

## 10. Upgrade path summary

```
SDK 1.x → 2.x
──────────────
1. Run getDeprecationNotices('1.x.x') to list what needs updating.
2. Replace deprecated calls using the 'replacement' field in each notice.
3. Run migrate(state, '1.x.x', '2.0.0', migrations) for any persisted state.
4. Call negotiateVersion(config) to confirm the deployed contract is compatible.
5. Remove createCompatClient — use StellarSplitClient directly.
```
