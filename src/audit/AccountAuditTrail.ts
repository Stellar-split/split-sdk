import * as crypto from 'crypto';

const subtle = crypto.webcrypto.subtle;

export type AccountAuditAction =
  | 'ACCOUNT_CREATED'
  | 'ACCOUNT_FUNDED'
  | 'ACCOUNT_UPDATED'
  | 'SIGNER_ADDED'
  | 'SIGNER_REMOVED'
  | 'THRESHOLD_UPDATED'
  | 'FLAGS_UPDATED'
  | 'DATA_ENTRY_SET'
  | 'DATA_ENTRY_REMOVED'
  | 'TRUSTLINE_ADDED'
  | 'TRUSTLINE_REMOVED'
  | 'ACCOUNT_MERGED'
  | 'ACCOUNT_SPONSORED'
  | string;

export interface AccountAuditEvent {
  accountId: string;
  actorId: string;
  action: AccountAuditAction;
  payload: Record<string, any>;
  timestamp: number;
  ledger?: number;
}

export interface AccountAuditEntry {
  event: AccountAuditEvent;
  hash: string;
  prevHash: string;
  index: number;
}

export interface AccountAuditReport {
  accountId: string;
  totalEvents: number;
  actions: Record<string, number>;
  firstTimestamp?: number;
  lastTimestamp?: number;
  root: string;
  valid: boolean;
  mismatchAt?: number;
}

export type AccountAuditListener = (entry: AccountAuditEntry) => void;

/**
 * Hash-chained audit trail for account operations.
 *
 * Every entry commits to the previous entry's hash, so any mutation of a
 * recorded event invalidates the chain and is reported by `verify()`.
 */
export class AccountAuditTrail {
  private entries: AccountAuditEntry[] = [];
  private listeners: Set<AccountAuditListener> = new Set();

  constructor(entries: AccountAuditEntry[] = []) {
    this.entries = [...entries];
  }

  private static async sha256Hex(data: string): Promise<string> {
    const dataBuffer = new TextEncoder().encode(data);
    const hashBuffer = await subtle.digest('SHA-256', dataBuffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private static hashInput(event: AccountAuditEvent, prevHash: string, index: number): string {
    return JSON.stringify({ event, prevHash, index });
  }

  onAppend(listener: AccountAuditListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  offAppend(listener: AccountAuditListener): void {
    this.listeners.delete(listener);
  }

  private emitAppend(entry: AccountAuditEntry): void {
    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // Listener errors must not break the audit chain.
      }
    }
  }

  /**
   * Appends an account event to the trail, chaining it to the previous hash.
   */
  async append(event: AccountAuditEvent): Promise<AccountAuditEntry> {
    const index = this.entries.length;
    const prevHash = index > 0
      ? this.entries[index - 1]!.hash
      : await AccountAuditTrail.sha256Hex('');
    const hash = await AccountAuditTrail.sha256Hex(
      AccountAuditTrail.hashInput(event, prevHash, index),
    );
    const entry: AccountAuditEntry = { event, hash, prevHash, index };
    this.entries.push(entry);
    this.emitAppend(entry);
    return entry;
  }

  /**
   * Logs an account operation, filling in the timestamp when omitted.
   */
  async logOperation(
    accountId: string,
    actorId: string,
    action: AccountAuditAction,
    payload: Record<string, any> = {},
    ledger?: number,
  ): Promise<AccountAuditEntry> {
    return this.append({
      accountId,
      actorId,
      action,
      payload,
      timestamp: Date.now(),
      ledger,
    });
  }

  /**
   * Returns a defensive copy of the recorded entries, optionally filtered by account.
   */
  getEntries(accountId?: string): AccountAuditEntry[] {
    return this.entries
      .filter(e => accountId === undefined || e.event.accountId === accountId)
      .map(e => ({ ...e, event: { ...e.event, payload: { ...e.event.payload } } }));
  }

  /**
   * Recomputes the chain and reports the first index that fails tamper checks.
   */
  async verify(): Promise<{ valid: boolean; mismatchAt?: number; length: number }> {
    let prevHash = await AccountAuditTrail.sha256Hex('');
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i]!;
      if (entry.index !== i) {
        return { valid: false, mismatchAt: i, length: this.entries.length };
      }
      if (entry.prevHash !== prevHash) {
        return { valid: false, mismatchAt: i, length: this.entries.length };
      }
      const expected = await AccountAuditTrail.sha256Hex(
        AccountAuditTrail.hashInput(entry.event, entry.prevHash, entry.index),
      );
      if (entry.hash !== expected) {
        return { valid: false, mismatchAt: i, length: this.entries.length };
      }
      prevHash = entry.hash;
    }
    return { valid: true, length: this.entries.length };
  }

  /**
   * Summarises the trail for an account: event counts per action, time span,
   * chain root and tamper-check result.
   */
  async report(accountId?: string): Promise<AccountAuditReport> {
    const entries = this.getEntries(accountId);
    const actions: Record<string, number> = {};
    let firstTimestamp: number | undefined;
    let lastTimestamp: number | undefined;

    for (const entry of entries) {
      actions[entry.event.action] = (actions[entry.event.action] ?? 0) + 1;
      const ts = entry.event.timestamp;
      if (firstTimestamp === undefined || ts < firstTimestamp) firstTimestamp = ts;
      if (lastTimestamp === undefined || ts > lastTimestamp) lastTimestamp = ts;
    }

    const verification = await this.verify();
    const root = entries.length > 0 ? entries[entries.length - 1]!.hash : await AccountAuditTrail.sha256Hex('');

    return {
      accountId: accountId ?? '*',
      totalEvents: entries.length,
      actions,
      firstTimestamp,
      lastTimestamp,
      root,
      valid: verification.valid,
      mismatchAt: verification.mismatchAt,
    };
  }
}
