/** One documented SDK member. */
export interface DocEntry {
  name: string;
  description: string;
  /** Example code snippets demonstrating usage. */
  examples?: string[];
  /** SDK version this member was introduced in, e.g. `"0.3.0"`. */
  since?: string;
}

/**
 * A small, self-contained documentation registry: SDK members register
 * their own doc entries (typically alongside their definition), and this
 * renders them to Markdown — a lightweight stand-in for a full
 * typedoc/API-extractor pipeline that still gives every module a place to
 * declare its own docs and examples.
 */
export class SdkDocumentationGenerator {
  private readonly entries = new Map<string, DocEntry>();

  /** Registers (or overwrites) the doc entry for `entry.name`. */
  register(entry: DocEntry): void {
    this.entries.set(entry.name, entry);
  }

  /** Returns the doc entry for `name`, if registered. */
  get(name: string): DocEntry | undefined {
    return this.entries.get(name);
  }

  /** Every registered entry name, in registration order. */
  list(): string[] {
    return Array.from(this.entries.keys());
  }

  /** Every registered entry introduced at or after `version` (using
   * simple lexicographic-after-split dotted-version comparison). Entries
   * with no `since` are excluded. */
  listSince(version: string): DocEntry[] {
    return Array.from(this.entries.values()).filter(
      (entry) => entry.since !== undefined && compareVersions(entry.since, version) >= 0,
    );
  }

  /** Renders every registered entry (or just `name`, if given) as a
   * single Markdown document. */
  toMarkdown(name?: string): string {
    const entries = name
      ? this.entries.has(name)
        ? [this.entries.get(name)!]
        : []
      : Array.from(this.entries.values());

    return entries
      .map((entry) => {
        const lines = [`## ${entry.name}`, '', entry.description];
        if (entry.since) {
          lines.push('', `_Since: ${entry.since}_`);
        }
        if (entry.examples?.length) {
          lines.push('', '### Examples', '');
          for (const example of entry.examples) {
            lines.push('```ts', example, '```', '');
          }
        }
        return lines.join('\n');
      })
      .join('\n\n');
  }
}

function compareVersions(a: string, b: string): number {
  const partsA = a.split('.').map(Number);
  const partsB = b.split('.').map(Number);
  const length = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < length; i++) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}
