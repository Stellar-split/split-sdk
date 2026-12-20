# Issue #1447 — Add Documentation Testing

## Overview

The SDK provides two distinct documentation systems:

1. **`ApiDocGenerator`** (`src/apiDocGenerator.ts`) — a runtime JSDoc parser that produces Markdown, HTML, and JSON documentation from TypeScript source strings, plus a navigable manifest and search index.
2. **`scripts/generate-docs.ts`** — a build-time tool that uses the TypeScript compiler API to parse exported symbols, extract `@example` blocks, run them, and emit the final `docs/API.md`.

Both systems include example-validation mechanisms that catch broken documentation before it ships.

---

## 1. ApiDocGenerator

**File:** `src/apiDocGenerator.ts`

### Construction

```typescript
import { ApiDocGenerator } from '@stellar-split/sdk';

const gen = new ApiDocGenerator({
  version: '2.1.0',

  // Map of module name → TypeScript source text to parse
  sources: {
    client: await fs.readFile('src/client.ts', 'utf8'),
    invoices: await fs.readFile('src/invoices.ts', 'utf8'),
  },

  // Optional: group modules into categories for navigation
  categories: {
    client:   'Core',
    invoices: 'Invoices',
  },

  title: 'split-sdk API Reference',
  includeDeprecated: true,  // default true
});
```

### Parsing

Parsing is called implicitly by every output method, but you can call it explicitly to inspect entries before generating output:

```typescript
gen.parse();

const entries = gen.getEntries();
// entries[0]: { id: 'client/createInvoice', name: 'createInvoice', kind: 'function', … }

const modules = gen.listModules();
// ['client', 'invoices']

const entry = gen.getEntry('client/createInvoice');
```

### JSDoc parsing rules

The parser extracts `/** … */` blocks and pairs each one with the declaration that immediately follows it. It recognizes:

| Tag | Parsed field |
|-----|-------------|
| `@param {type} name - desc` | `params: DocParam[]` |
| `@returns desc` | `returns?: string` |
| `@throws desc` | `tags[]` with `tag: "throws"` |
| `@example` | `examples: string[]` |
| `@deprecated message` | `deprecated: true`, `deprecationMessage` |
| `@since version` | `since?: string` |
| `@see reference` | `tags[]` with `tag: "see"` |

### Generating output

```typescript
// Markdown — full reference document
const md = gen.generateMarkdown();

// HTML — self-contained page (no external dependencies)
const html = gen.generateHtml();

// JSON — structured data for custom renderers
const json = gen.generateJson();

// Pick format at runtime
const output = gen.generate('markdown');   // 'markdown' | 'html' | 'json'

// Per-module markdown page
const clientDocs = gen.generateModuleMarkdown('client');  // null if module has no entries

// Index page (table of contents)
const index = gen.generateIndex();
```

### Navigation tree

```typescript
const nav = gen.buildNavigation();
// {
//   label: 'API Reference',
//   key: 'root',
//   children: [
//     {
//       label: 'Core',
//       key: 'core',
//       children: [
//         { label: 'client', key: 'client', children: [], entryIds: ['client/createInvoice', …] }
//       ],
//       entryIds: []
//     },
//     …
//   ],
//   entryIds: []
// }
```

### Search

```typescript
const results = gen.search('invoice');
// Returns entries whose name, description, or tags contain "invoice".
// Name matches come first, then description/module matches, then tag matches.

const deprecated = gen.search('@deprecated');
```

### DocManifest

```typescript
const manifest = gen.generateManifest();
// {
//   version: '2.1.0',
//   generatedAt: '2026-12-20T10:00:00.000Z',
//   entries: { 'client/createInvoice': { … }, … },
//   navigation: { … },
//   index: ['client/createInvoice', 'client/getInvoice', …],  // sorted
// }
```

The manifest is suitable for embedding in a documentation site or distributing alongside the package for IDE tooling.

---

## 2. Build-time doc generator and example runner

**File:** `scripts/generate-docs.ts`

This script runs at build time (or in CI) to regenerate `docs/API.md` and validate every `@example` block.

### Running

```bash
npx tsx scripts/generate-docs.ts
```

Output: `docs/API.md` and `docs/error-codes.md` (from `src/errors.ts`).

### What it does

1. **Parses `src/index.ts`** using the TypeScript compiler API to find all `export { … } from '…'` statements.
2. **Resolves each export** to its source file and extracts the TypeScript signature and JSDoc via `ts.getLeadingCommentRanges`.
3. **Extracts examples** from every `@example` block. Fenced code snippets (` ``` typescript `) are unwrapped. Lines matching `// => expectedValue` mark the expected return value.
4. **Validates examples** syntactically using `ts.createSourceFile` — a parse error exits with code 1.
5. **Runs examples** in an isolated `new Function(…)` scope. If the example has a `// => …` annotation, the actual return value is compared against the expected string.
6. **Reports failures** to stderr with the export name, expected value, and actual value.
7. **Renders markdown** grouping exports by module area: `client`, `wallets`, `simulation`, `plugins`, `telemetry`, `other`.
8. **Generates error code docs** from the `ERROR_CODES` object in `src/errors.ts`.

### Exit code

| Exit code | Meaning |
|-----------|---------|
| `0` | All examples passed; docs written |
| `1` | One or more examples failed |

### Annotating examples for testing

```typescript
/**
 * Clamps a value between min and max.
 *
 * @example
 * ```typescript
 * clamp(5, 0, 10)
 * // => 5
 * clamp(-3, 0, 10)
 * // => 0
 * ```
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
```

The `// => 5` annotation causes the runner to execute `clamp(5, 0, 10)` and assert that `JSON.stringify(result)` equals `"5"`.

Examples without a `// => …` annotation are still syntax-validated and executed (for runtime errors), but their return value is not checked.

### Example output

```
Generated docs for 94 exports (client=12, wallets=8, simulation=5, plugins=3, telemetry=11, other=55);
tested 42 examples (42 passed).
```

If examples fail:

```
Documentation example failures (2):
  - [clamp] Result mismatch for clamp: expected 0, got -3
  - [formatAddress] Syntax error in example for formatAddress: ')' expected
```

---

## 3. Writing testable documentation

### Rules for `@example` blocks

1. Each example must be a complete, self-contained TypeScript expression or statement block.
2. Use `// => value` on the last expression line to assert the return value.
3. Import statements inside examples are not supported by the runner — examples are executed in an isolated function scope without module resolution. Use only literals and language builtins.
4. BigInt literals (`100n`) and async examples are both supported.
5. Keep examples short. The runner truncates output at 30 000 characters.

### Example: testing a pure function

```typescript
/**
 * Converts stroops to XLM.
 *
 * @example
 * ```typescript
 * stroopsToXlm(10_000_000n)
 * // => 1
 * ```
 */
export function stroopsToXlm(stroops: bigint): number {
  return Number(stroops) / 10_000_000;
}
```

### Example: documenting a class without testing construction

```typescript
/**
 * Formats a Stellar address for display.
 *
 * @example
 * ```typescript
 * formatAddress('GABC1234567890WXYZ1234567890ABCDEF1234567890WXYZ1234567890AB')
 * // => "GABC…AB"
 * ```
 */
export function formatAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-2)}`;
}
```

### Example: multi-statement examples (no assertion)

```typescript
/**
 * @example
 * ```typescript
 * const tracker = new AnalyticsTracker({ enabled: true });
 * tracker.trackEvent({ name: 'test', category: 'general' });
 * const report = tracker.getReport();
 * ```
 */
```

Multi-statement examples without `// => …` are syntax-validated and executed. If construction throws, the example fails.

---

## 4. DocEntry type reference

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | `"moduleName/symbolName"` |
| `name` | `string` | Symbol name |
| `module` | `string` | Module key |
| `kind` | `DocEntryKind` | `function` \| `class` \| `interface` \| `type` \| `variable` \| `module` \| `method` \| `property` |
| `description` | `string` | Main JSDoc description |
| `params` | `DocParam[]` | Parsed `@param` tags |
| `returns` | `string \| undefined` | Parsed `@returns` text |
| `examples` | `string[]` | Raw `@example` blocks |
| `deprecated` | `boolean` | `true` when `@deprecated` is present |
| `deprecationMessage` | `string \| undefined` | Optional deprecation message |
| `since` | `string \| undefined` | Version from `@since` |
| `tags` | `DocTag[]` | Remaining unhandled tags |
| `sourceFile` | `string \| undefined` | Source module key |

---

## 5. Integrating into CI

```yaml
# .github/workflows/docs.yml
name: Documentation

on: [push, pull_request]

jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci
      - run: npx tsx scripts/generate-docs.ts
      - name: Verify docs are up to date
        run: git diff --exit-code docs/API.md docs/error-codes.md
```

If `generate-docs.ts` exits 1 (broken examples) or the generated files differ from what is committed, the workflow fails and surfaces the failure report in the CI logs.

---

## 6. Programmatic use of ApiDocGenerator

```typescript
import { ApiDocGenerator } from '@stellar-split/sdk';
import { readFileSync } from 'fs';

const gen = new ApiDocGenerator({
  version: process.env.npm_package_version ?? '0.0.0',
  sources: Object.fromEntries(
    ['client', 'invoices', 'payments'].map((m) => [
      m,
      readFileSync(`src/${m}.ts`, 'utf8'),
    ])
  ),
});

// Incremental re-parse after editing a source
gen.parse();

// Serve search results via an API route
app.get('/docs/search', (req, res) => {
  res.json(gen.search(req.query.q as string));
});

// Output static files
writeFileSync('docs/API.md', gen.generateMarkdown());
writeFileSync('docs/api.json', gen.generateJson());
writeFileSync('docs/index.html', gen.generateHtml());
```
