export interface SdkExample {
  name: string;
  description: string;
  /** Tags used to group related examples, e.g. `['payments', 'retry']`. */
  tags?: string[];
  /** The example's runnable code, executed by {@link SdkExampleRegistry.run}. */
  run: () => unknown | Promise<unknown>;
}

/**
 * A registry of runnable SDK usage examples. Each example is both
 * documentation (name, description, tags) and an executable best-practice
 * demonstration that {@link run} can invoke to confirm it still works.
 */
export class SdkExampleRegistry {
  private readonly examples = new Map<string, SdkExample>();

  /** Registers `example`, keyed by `example.name`. */
  register(example: SdkExample): void {
    this.examples.set(example.name, example);
  }

  /** Returns the registered example metadata for `name`, if any. */
  get(name: string): SdkExample | undefined {
    return this.examples.get(name);
  }

  /** Every registered example name. */
  list(): string[] {
    return Array.from(this.examples.keys());
  }

  /** Every registered example whose tags include `tag`. */
  listByTag(tag: string): SdkExample[] {
    return Array.from(this.examples.values()).filter((e) => e.tags?.includes(tag));
  }

  /** Executes the named example's `run` function and returns its result.
   * Throws if the example isn't registered. */
  async run(name: string): Promise<unknown> {
    const example = this.examples.get(name);
    if (!example) {
      throw new Error(`SdkExampleRegistry: unknown example "${name}"`);
    }
    return example.run();
  }

  /** Runs every registered example, returning a map of name to either its
   * result or the error it threw — useful as a lightweight smoke test
   * that every documented example still executes without throwing. */
  async runAll(): Promise<Map<string, { ok: true; result: unknown } | { ok: false; error: unknown }>> {
    const results = new Map<string, { ok: true; result: unknown } | { ok: false; error: unknown }>();
    for (const [name, example] of this.examples) {
      try {
        results.set(name, { ok: true, result: await example.run() });
      } catch (error) {
        results.set(name, { ok: false, error });
      }
    }
    return results;
  }
}
