import type { SdkExampleRegistry } from './sdkExamples.js';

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

/** A tutorial section rendered into the generated documentation bundle. */
export interface TutorialSection {
  title: string;
  /** Markdown body of the tutorial. */
  body: string;
  /** Optional ordering weight; lower values render first. */
  order?: number;
}

/** A reference table rendered into the generated documentation bundle. */
export interface ReferenceTable {
  title: string;
  columns: string[];
  rows: string[][];
}

/** Options for {@link DocumentationBundleGenerator}. */
export interface DocumentationBundleOptions {
  /** Title of the generated documentation bundle. */
  title?: string;
  /** SDK version the bundle documents. */
  version?: string;
}

/**
 * Generates a complete documentation bundle — API reference, examples,
 * tutorials and reference material — from a {@link SdkDocumentationGenerator}
 * and an {@link SdkExampleRegistry}, and renders it as a single Markdown
 * document with a table of contents.
 */
export class DocumentationBundleGenerator {
  private readonly tutorials: TutorialSection[] = [];
  private readonly references: ReferenceTable[] = [];

  constructor(
    private readonly docs: SdkDocumentationGenerator,
    private readonly examples: SdkExampleRegistry,
    private readonly options: DocumentationBundleOptions = {},
  ) {}

  /** Registers a tutorial section. */
  addTutorial(section: TutorialSection): void {
    this.tutorials.push(section);
  }

  /** Registers a reference table. */
  addReference(table: ReferenceTable): void {
    this.references.push(table);
  }

  /** Renders the API reference section from the documentation registry. */
  renderApiReference(): string {
    const names = this.docs.list();
    if (names.length === 0) {
      return '## API Reference\n\n_No API entries registered._';
    }
    const body = names.map((name) => this.docs.toMarkdown(name)).join('\n\n');
    return `## API Reference\n\n${body}`;
  }

  /** Renders the examples section from the example registry. */
  renderExamples(): string {
    const names = this.examples.list();
    if (names.length === 0) {
      return '## Examples\n\n_No examples registered._';
    }
    const lines = ['## Examples', ''];
    for (const name of names) {
      const example = this.examples.get(name);
      if (!example) continue;
      lines.push(`### ${example.name}`, '', example.description);
      if (example.tags?.length) {
        lines.push('', `_Tags: ${example.tags.join(', ')}_`);
      }
      lines.push('');
    }
    return lines.join('\n').trimEnd();
  }

  /** Renders the tutorials section, ordered by `order` then title. */
  renderTutorials(): string {
    if (this.tutorials.length === 0) {
      return '## Tutorials\n\n_No tutorials registered._';
    }
    const sorted = [...this.tutorials].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title),
    );
    const lines = ['## Tutorials', ''];
    for (const section of sorted) {
      lines.push(`### ${section.title}`, '', section.body.trim(), '');
    }
    return lines.join('\n').trimEnd();
  }

  /** Renders the reference material section as Markdown tables. */
  renderReference(): string {
    if (this.references.length === 0) {
      return '## Reference\n\n_No reference tables registered._';
    }
    const lines = ['## Reference', ''];
    for (const table of this.references) {
      lines.push(`### ${table.title}`, '');
      lines.push(`| ${table.columns.join(' | ')} |`);
      lines.push(`| ${table.columns.map(() => '---').join(' | ')} |`);
      for (const row of table.rows) {
        const cells = table.columns.map((_, i) => (row[i] ?? '').replace(/\|/g, '\\|'));
        lines.push(`| ${cells.join(' | ')} |`);
      }
      lines.push('');
    }
    return lines.join('\n').trimEnd();
  }

  /** Renders the full documentation bundle as a single Markdown document. */
  toMarkdown(): string {
    const title = this.options.title ?? 'SDK Documentation';
    const versionLine = this.options.version ? `\n\n_Version: ${this.options.version}_` : '';
    const sections = [
      this.renderApiReference(),
      this.renderExamples(),
      this.renderTutorials(),
      this.renderReference(),
    ];
    const toc = [
      '- [API Reference](#api-reference)',
      '- [Examples](#examples)',
      '- [Tutorials](#tutorials)',
      '- [Reference](#reference)',
    ].join('\n');
    return `# ${title}${versionLine}\n\n## Table of Contents\n\n${toc}\n\n---\n\n${sections.join('\n\n---\n\n')}\n`;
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
