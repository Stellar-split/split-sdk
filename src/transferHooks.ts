export interface TransferContext {
  from: string;
  to: string;
  amount: number;
  asset: string;
}

/** A transfer hook: may inspect/reject the transfer by throwing, or
 * return a (possibly modified) context for subsequent hooks to see. */
export type TransferHook = (ctx: TransferContext) => TransferContext | Promise<TransferContext>;

/**
 * A registry of transfer hooks run in order before a client-side transfer
 * proceeds — e.g. for compliance checks, fee injection, or analytics —
 * mirroring an on-chain transfer-hook extension point in client code.
 */
export class TransferHookRegistry {
  private readonly hooks: TransferHook[] = [];

  /** Registers `hook`, run after every previously registered hook. */
  register(hook: TransferHook): void {
    this.hooks.push(hook);
  }

  /** Number of currently registered hooks. */
  count(): number {
    return this.hooks.length;
  }

  /** Removes every registered hook. */
  clear(): void {
    this.hooks.length = 0;
  }

  /** Runs every registered hook over `ctx` in registration order,
   * threading each hook's returned context into the next. If a hook
   * throws, execution stops and the error propagates to the caller —
   * no subsequent hook runs for that transfer. */
  async run(ctx: TransferContext): Promise<TransferContext> {
    let current = ctx;
    for (const hook of this.hooks) {
      current = await hook(current);
    }
    return current;
  }
}
