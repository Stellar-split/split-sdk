/**
 * Account state observation.
 *
 * Polls an account snapshot source and emits change events whenever the
 * observed state differs from the previous snapshot. Consumers subscribe via
 * the observer pattern (`on` / `off`) and receive a typed event describing
 * exactly which fields changed.
 */

import { TypedEventEmitter } from "./events/TypedEventEmitter.js";

/** A point-in-time snapshot of the account state being observed. */
export interface AccountSnapshot {
  /** Account address being observed. */
  accountId: string;
  /** Native XLM balance in stroops. */
  balance: bigint;
  /** Sequence number of the account. */
  sequence: string;
  /** Number of subentries owned by the account. */
  subentryCount: number;
  /** Optional account flags bitmask. */
  flags?: number;
  /** Optional arbitrary key/value data attached to the account. */
  data?: Record<string, string>;
}

/** Names of the fields that can change between two snapshots. */
export type AccountChangeField = "balance" | "sequence" | "subentryCount" | "flags" | "data";

/** Payload emitted for every detected account state change. */
export interface AccountChangeEvent {
  /** Account address the change belongs to. */
  accountId: string;
  /** Fields whose values differ from the previous snapshot. */
  changed: AccountChangeField[];
  /** Snapshot observed before the change. */
  previous: AccountSnapshot;
  /** Snapshot observed after the change. */
  current: AccountSnapshot;
  /** Unix ms timestamp when the change was detected. */
  timestamp: number;
}

/** Event map understood by {@link AccountObserver}. */
export interface AccountObserverEvents {
  change: AccountChangeEvent;
  error: Error;
}

/** Fetches the current state of an account. */
export type AccountSnapshotFetcher = (accountId: string) => Promise<AccountSnapshot>;

/** Options controlling how an {@link AccountObserver} polls. */
export interface AccountObserverOptions {
  /** Polling interval in milliseconds. Defaults to 5000. */
  intervalMs?: number;
  /** Emit an initial `change` event for the first snapshot. Defaults to false. */
  emitInitial?: boolean;
}

/**
 * Compare two snapshots and return the list of fields that changed.
 *
 * @param previous - Earlier snapshot.
 * @param current  - Later snapshot.
 * @returns The changed field names, empty when the snapshots are equal.
 */
export function detectAccountChanges(
  previous: AccountSnapshot,
  current: AccountSnapshot,
): AccountChangeField[] {
  const changed: AccountChangeField[] = [];
  if (previous.balance !== current.balance) changed.push("balance");
  if (previous.sequence !== current.sequence) changed.push("sequence");
  if (previous.subentryCount !== current.subentryCount) changed.push("subentryCount");
  if ((previous.flags ?? 0) !== (current.flags ?? 0)) changed.push("flags");
  if (!sameData(previous.data, current.data)) changed.push("data");
  return changed;
}

function sameData(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined,
): boolean {
  const left = a ?? {};
  const right = b ?? {};
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

/**
 * Observes an account's state and notifies subscribers when it changes.
 *
 * ```ts
 * const observer = new AccountObserver(fetchAccount, "GABC...", { intervalMs: 1000 });
 * observer.on("change", (event) => console.log(event.changed));
 * observer.start();
 * ```
 */
export class AccountObserver {
  private readonly emitter = new TypedEventEmitter<AccountObserverEvents>();
  private readonly intervalMs: number;
  private readonly emitInitial: boolean;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastSnapshot: AccountSnapshot | undefined;
  private polling = false;

  constructor(
    private readonly fetchSnapshot: AccountSnapshotFetcher,
    private readonly accountId: string,
    options: AccountObserverOptions = {},
  ) {
    this.intervalMs = options.intervalMs ?? 5000;
    this.emitInitial = options.emitInitial ?? false;
  }

  /** Subscribe to an observer event. Returns an unsubscribe function. */
  on<K extends keyof AccountObserverEvents>(
    event: K,
    listener: (payload: AccountObserverEvents[K]) => void,
  ): () => void {
    return this.emitter.on(event, listener);
  }

  /** Remove a previously registered listener. */
  off<K extends keyof AccountObserverEvents>(
    event: K,
    listener: (payload: AccountObserverEvents[K]) => void,
  ): void {
    this.emitter.off(event, listener);
  }

  /** Whether the observer is currently polling. */
  get isRunning(): boolean {
    return this.timer !== undefined;
  }

  /** The most recently observed snapshot, if any. */
  get snapshot(): AccountSnapshot | undefined {
    return this.lastSnapshot;
  }

  /** Begin polling for account state changes. */
  start(): void {
    if (this.timer !== undefined) return;
    void this.poll();
    this.timer = setInterval(() => void this.poll(), this.intervalMs);
  }

  /** Stop polling for account state changes. */
  stop(): void {
    if (this.timer === undefined) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /**
   * Fetch the account state once and emit a `change` event when it differs
   * from the previously observed snapshot.
   */
  async poll(): Promise<AccountChangeEvent | undefined> {
    if (this.polling) return undefined;
    this.polling = true;
    try {
      const current = await this.fetchSnapshot(this.accountId);
      const previous = this.lastSnapshot;
      this.lastSnapshot = current;
      if (previous === undefined) {
        if (!this.emitInitial) return undefined;
        const event: AccountChangeEvent = {
          accountId: this.accountId,
          changed: ["balance", "sequence", "subentryCount", "flags", "data"],
          previous: current,
          current,
          timestamp: Date.now(),
        };
        this.emitter.emit("change", event);
        return event;
      }
      const changed = detectAccountChanges(previous, current);
      if (changed.length === 0) return undefined;
      const event: AccountChangeEvent = {
        accountId: this.accountId,
        changed,
        previous,
        current,
        timestamp: Date.now(),
      };
      this.emitter.emit("change", event);
      return event;
    } catch (error) {
      this.emitter.emit("error", error instanceof Error ? error : new Error(String(error)));
      return undefined;
    } finally {
      this.polling = false;
    }
  }
}
