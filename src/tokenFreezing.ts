import type { Keypair } from "@stellar/stellar-sdk";
import type { AdminFreezeResult, AdminUnfreezeResult } from "./types.js";

/** Lifecycle state of a token freeze. */
export type TokenFreezeState = "active" | "frozen" | "thawed";

/** Recorded freeze entry for a token. */
export interface TokenFreezeRecord {
  tokenId: string;
  state: TokenFreezeState;
  reason: string;
  adminAddress: string;
  frozenAt: number;
  thawedAt?: number;
  txHash: string;
}

/** Notification emitted on freeze/thaw transitions. */
export interface TokenFreezeNotification {
  type: "token:frozen" | "token:thawed";
  tokenId: string;
  adminAddress: string;
  reason?: string;
  timestamp: number;
}

export type TokenFreezeNotifier = (n: TokenFreezeNotification) => void;

export interface TokenFreezeManagerOptions {
  /** Optional sink for freeze/thaw notifications. */
  notify?: TokenFreezeNotifier;
  /** Clock override (ms). Defaults to Date.now. */
  now?: () => number;
}

/**
 * Manages token freezing state: freeze, safe thaw, state queries and
 * notifications. Thawing is idempotent and refuses to thaw unknown tokens.
 */
export class TokenFreezeManager {
  private readonly records = new Map<string, TokenFreezeRecord>();
  private readonly notify?: TokenFreezeNotifier;
  private readonly now: () => number;

  constructor(options: TokenFreezeManagerOptions = {}) {
    this.notify = options.notify;
    this.now = options.now ?? (() => Date.now());
  }

  /** Returns the current state of a token, or "active" if never frozen. */
  getState(tokenId: string): TokenFreezeState {
    return this.records.get(tokenId)?.state ?? "active";
  }

  /** Returns the recorded freeze entry, if any. */
  getRecord(tokenId: string): TokenFreezeRecord | undefined {
    return this.records.get(tokenId);
  }

  /** True when the token is currently frozen. */
  isFrozen(tokenId: string): boolean {
    return this.getState(tokenId) === "frozen";
  }

  /**
   * Freezes a token. Freezing an already-frozen token is a no-op that returns
   * the existing record.
   */
  freeze(
    tokenId: string,
    reason: string,
    adminKeypair: Keypair,
    txHash = ""
  ): AdminFreezeResult {
    const existing = this.records.get(tokenId);
    if (existing && existing.state === "frozen") {
      return {
        txHash: existing.txHash,
        invoiceId: tokenId,
        adminAddress: existing.adminAddress,
        reason: existing.reason,
        timestamp: existing.frozenAt,
      };
    }

    const timestamp = this.now();
    const adminAddress = adminKeypair.publicKey();
    const record: TokenFreezeRecord = {
      tokenId,
      state: "frozen",
      reason,
      adminAddress,
      frozenAt: timestamp,
      txHash,
    };
    this.records.set(tokenId, record);
    this.notify?.({
      type: "token:frozen",
      tokenId,
      adminAddress,
      reason,
      timestamp,
    });

    return {
      txHash,
      invoiceId: tokenId,
      adminAddress,
      reason,
      timestamp,
    };
  }

  /**
   * Safely thaws a frozen token. Thawing an unknown or already-thawed token is
   * a no-op that returns the existing record (or a synthetic result).
   */
  thaw(
    tokenId: string,
    adminKeypair: Keypair,
    txHash = ""
  ): AdminUnfreezeResult {
    const existing = this.records.get(tokenId);
    const timestamp = this.now();
    const adminAddress = adminKeypair.publicKey();

    if (!existing) {
      return { txHash, invoiceId: tokenId, adminAddress, timestamp };
    }

    if (existing.state !== "frozen") {
      return {
        txHash: existing.txHash,
        invoiceId: tokenId,
        adminAddress: existing.adminAddress,
        timestamp: existing.thawedAt ?? existing.frozenAt,
      };
    }

    const thawed: TokenFreezeRecord = {
      ...existing,
      state: "thawed",
      thawedAt: timestamp,
      txHash,
    };
    this.records.set(tokenId, thawed);
    this.notify?.({
      type: "token:thawed",
      tokenId,
      adminAddress,
      timestamp,
    });

    return { txHash, invoiceId: tokenId, adminAddress, timestamp };
  }

  /** Clears all recorded freeze state. */
  reset(): void {
    this.records.clear();
  }
}
