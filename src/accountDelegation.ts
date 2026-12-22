/**
 * Account delegation — grants a secondary address limited authority to act on
 * behalf of an owner account, with explicit limits, secure authority transfer
 * and revocation.
 */

/** A single spending/operation limit attached to a delegation. */
export interface DelegationLimits {
  /** Maximum total amount (in stroops) the delegate may move. */
  maxAmount?: bigint;
  /** Maximum number of operations the delegate may perform. */
  maxOperations?: number;
  /** Unix timestamp (ms) after which the delegation is no longer valid. */
  expiresAt?: number;
}

/** A delegation record held by the owner account. */
export interface AccountDelegation {
  /** Owner account that granted the delegation. */
  owner: string;
  /** Address authorized to act on the owner's behalf. */
  delegate: string;
  /** Limits enforced on every delegated action. */
  limits: DelegationLimits;
  /** Amount already spent by the delegate (stroops). */
  spentAmount: bigint;
  /** Number of operations already performed by the delegate. */
  operationCount: number;
  /** Whether the delegation is currently active. */
  active: boolean;
  /** Unix timestamp (ms) when the delegation was created. */
  createdAt: number;
}

/** Lifecycle events emitted by the delegation manager. */
export type AccountDelegationEvent =
  | { type: "delegation:created"; owner: string; delegate: string }
  | { type: "delegation:revoked"; owner: string; delegate: string }
  | { type: "delegation:transferred"; owner: string; from: string; to: string };

/** Listener invoked for each emitted delegation event. */
export type AccountDelegationListener = (event: AccountDelegationEvent) => void;

/** Error thrown when a delegation cannot be created or used. */
export class DelegationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DelegationError";
  }
}

/**
 * In-memory manager for account delegations.
 *
 * Enforces per-delegation limits, supports secure authority transfer (the
 * owner must confirm the transfer) and revocation.
 */
export class AccountDelegationManager {
  private readonly delegations = new Map<string, AccountDelegation>();
  private readonly listeners = new Set<AccountDelegationListener>();

  private static key(owner: string, delegate: string): string {
    return `${owner}:${delegate}`;
  }

  /** Grant `delegate` authority to act for `owner` under the given limits. */
  delegate(
    owner: string,
    delegate: string,
    limits: DelegationLimits = {},
  ): AccountDelegation {
    if (!owner || !delegate) {
      throw new DelegationError("Owner and delegate addresses are required.");
    }
    if (owner === delegate) {
      throw new DelegationError("An account cannot delegate to itself.");
    }
    const key = AccountDelegationManager.key(owner, delegate);
    if (this.delegations.has(key)) {
      throw new DelegationError("Delegation already exists for this delegate.");
    }
    const record: AccountDelegation = {
      owner,
      delegate,
      limits: { ...limits },
      spentAmount: 0n,
      operationCount: 0,
      active: true,
      createdAt: Date.now(),
    };
    this.delegations.set(key, record);
    this.emit({ type: "delegation:created", owner, delegate });
    return record;
  }

  /** Return the active delegation for `owner`/`delegate`, or undefined. */
  get(owner: string, delegate: string): AccountDelegation | undefined {
    const record = this.delegations.get(
      AccountDelegationManager.key(owner, delegate),
    );
    if (!record || !record.active) return undefined;
    if (this.isExpired(record)) return undefined;
    return record;
  }

  /** List all active delegations granted by `owner`. */
  list(owner: string): AccountDelegation[] {
    return [...this.delegations.values()].filter(
      (d) => d.owner === owner && d.active && !this.isExpired(d),
    );
  }

  /**
   * Authorize a delegated action of `amount` stroops on behalf of `owner`.
   * Throws when the delegation is missing, expired, revoked or over limit.
   */
  authorize(owner: string, delegate: string, amount: bigint): void {
    const record = this.get(owner, delegate);
    if (!record) {
      throw new DelegationError("No active delegation for this delegate.");
    }
    if (amount < 0n) {
      throw new DelegationError("Delegated amount must be non-negative.");
    }
    if (
      record.limits.maxAmount !== undefined &&
      record.spentAmount + amount > record.limits.maxAmount
    ) {
      throw new DelegationError("Delegation amount limit exceeded.");
    }
    if (
      record.limits.maxOperations !== undefined &&
      record.operationCount + 1 > record.limits.maxOperations
    ) {
      throw new DelegationError("Delegation operation limit exceeded.");
    }
    record.spentAmount += amount;
    record.operationCount += 1;
  }

  /**
   * Transfer authority from one delegate to another. The owner must confirm
   * the transfer, and the new delegate must not already hold a delegation.
   */
  transferAuthority(
    owner: string,
    from: string,
    to: string,
    confirmedByOwner: boolean,
  ): AccountDelegation {
    if (!confirmedByOwner) {
      throw new DelegationError("Authority transfer requires owner confirmation.");
    }
    if (!to) {
      throw new DelegationError("New delegate address is required.");
    }
    if (to === owner) {
      throw new DelegationError("An account cannot delegate to itself.");
    }
    const existing = this.get(owner, from);
    if (!existing) {
      throw new DelegationError("No active delegation to transfer.");
    }
    if (this.delegations.has(AccountDelegationManager.key(owner, to))) {
      throw new DelegationError("Target already holds a delegation.");
    }
    this.delegations.delete(AccountDelegationManager.key(owner, from));
    const record: AccountDelegation = {
      ...existing,
      delegate: to,
      spentAmount: 0n,
      operationCount: 0,
      createdAt: Date.now(),
    };
    this.delegations.set(AccountDelegationManager.key(owner, to), record);
    this.emit({ type: "delegation:transferred", owner, from, to });
    return record;
  }

  /** Revoke a delegation. Returns true when an active delegation was removed. */
  revoke(owner: string, delegate: string): boolean {
    const key = AccountDelegationManager.key(owner, delegate);
    const record = this.delegations.get(key);
    if (!record || !record.active) return false;
    record.active = false;
    this.delegations.delete(key);
    this.emit({ type: "delegation:revoked", owner, delegate });
    return true;
  }

  /** Subscribe to delegation lifecycle events. Returns an unsubscribe fn. */
  onEvent(listener: AccountDelegationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private isExpired(record: AccountDelegation): boolean {
    return (
      record.limits.expiresAt !== undefined &&
      record.limits.expiresAt <= Date.now()
    );
  }

  private emit(event: AccountDelegationEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Listener failures must not break the manager.
      }
    }
  }
}
