/**
 * Account permission system (Issue #1497).
 *
 * Provides permission rules, grant/revoke operations, verification and
 * enforcement for Stellar accounts. Permissions are scoped per account and
 * identified by a permission name (e.g. "invoice:create", "payment:settle").
 *
 * Deny-by-default: an account holds no permissions until explicitly granted.
 * Wildcard grants ("*") and prefix grants ("invoice:*") are supported.
 */

import { StellarSplitError } from "../errors.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A single permission grant for an account. */
export interface PermissionGrant {
  /** Stellar G… address of the account holding the permission. */
  accountId: string;
  /** Permission identifier, e.g. "invoice:create" or "*". */
  permission: string;
  /** Optional expiry timestamp (ms since epoch). Omit for no expiry. */
  expiresAt?: number;
  /** Optional free-form metadata attached to the grant. */
  metadata?: Record<string, unknown>;
}

/** Result of a permission verification. */
export interface PermissionCheckResult {
  /** Whether the account holds the permission. */
  allowed: boolean;
  /** The permission that was checked. */
  permission: string;
  /** The account that was checked. */
  accountId: string;
  /** Reason for the decision (e.g. "granted", "expired", "not_granted"). */
  reason: string;
}

/** Options for {@link AccountPermissionManager}. */
export interface AccountPermissionManagerOptions {
  /** Clock used for expiry checks (defaults to Date.now). */
  now?: () => number;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Thrown when an account lacks a required permission. */
export class PermissionDeniedError extends StellarSplitError {
  readonly accountId: string;
  readonly permission: string;

  constructor(accountId: string, permission: string, reason = "not_granted") {
    super(
      `Account ${accountId} lacks permission "${permission}" (${reason})`,
      "PERMISSION_DENIED",
      { accountId, permission, reason },
    );
    this.name = "PermissionDeniedError";
    this.accountId = accountId;
    this.permission = permission;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// AccountPermissionManager
// ---------------------------------------------------------------------------

/**
 * In-memory account permission manager supporting grant, revoke, verification
 * and enforcement.
 */
export class AccountPermissionManager {
  private readonly grants = new Map<string, Map<string, PermissionGrant>>();
  private readonly now: () => number;

  constructor(options: AccountPermissionManagerOptions = {}) {
    this.now = options.now ?? Date.now;
  }

  /**
   * Grant a permission to an account. Re-granting an existing permission
   * replaces the previous grant (e.g. to extend its expiry).
   */
  grant(grant: PermissionGrant): void {
    if (!grant.accountId) {
      throw new StellarSplitError(
        "accountId is required to grant a permission",
        "INVALID_PERMISSION_GRANT",
      );
    }
    if (!grant.permission) {
      throw new StellarSplitError(
        "permission is required to grant a permission",
        "INVALID_PERMISSION_GRANT",
      );
    }
    let accountGrants = this.grants.get(grant.accountId);
    if (!accountGrants) {
      accountGrants = new Map();
      this.grants.set(grant.accountId, accountGrants);
    }
    accountGrants.set(grant.permission, { ...grant });
  }

  /**
   * Revoke a permission from an account.
   *
   * @returns true if a grant existed and was removed, false otherwise.
   */
  revoke(accountId: string, permission: string): boolean {
    const accountGrants = this.grants.get(accountId);
    if (!accountGrants) {
      return false;
    }
    const removed = accountGrants.delete(permission);
    if (accountGrants.size === 0) {
      this.grants.delete(accountId);
    }
    return removed;
  }

  /** Revoke all permissions held by an account. */
  revokeAll(accountId: string): number {
    const accountGrants = this.grants.get(accountId);
    if (!accountGrants) {
      return 0;
    }
    const count = accountGrants.size;
    this.grants.delete(accountId);
    return count;
  }

  /** List all active (non-expired) permissions held by an account. */
  list(accountId: string): PermissionGrant[] {
    const accountGrants = this.grants.get(accountId);
    if (!accountGrants) {
      return [];
    }
    const now = this.now();
    const active: PermissionGrant[] = [];
    for (const grant of accountGrants.values()) {
      if (grant.expiresAt === undefined || grant.expiresAt > now) {
        active.push({ ...grant });
      }
    }
    return active;
  }

  /** Check whether an account holds a permission, with a detailed result. */
  verify(accountId: string, permission: string): PermissionCheckResult {
    const accountGrants = this.grants.get(accountId);
    if (!accountGrants) {
      return { allowed: false, permission, accountId, reason: "not_granted" };
    }

    const now = this.now();
    const candidates = this.matchingGrants(accountGrants, permission);

    if (candidates.length === 0) {
      return { allowed: false, permission, accountId, reason: "not_granted" };
    }

    let sawExpired = false;
    for (const grant of candidates) {
      if (grant.expiresAt === undefined || grant.expiresAt > now) {
        return { allowed: true, permission, accountId, reason: "granted" };
      }
      sawExpired = true;
    }

    return {
      allowed: false,
      permission,
      accountId,
      reason: sawExpired ? "expired" : "not_granted",
    };
  }

  /** Check whether an account holds a permission. */
  has(accountId: string, permission: string): boolean {
    return this.verify(accountId, permission).allowed;
  }

  /**
   * Enforce that an account holds a permission, throwing
   * {@link PermissionDeniedError} otherwise.
   */
  enforce(accountId: string, permission: string): void {
    const result = this.verify(accountId, permission);
    if (!result.allowed) {
      throw new PermissionDeniedError(accountId, permission, result.reason);
    }
  }

  /**
   * Enforce that an account holds every permission in the list.
   */
  enforceAll(accountId: string, permissions: string[]): void {
    for (const permission of permissions) {
      this.enforce(accountId, permission);
    }
  }

  /**
   * Find grants that satisfy the requested permission: exact match, a
   * wildcard grant ("*"), or a prefix grant ("invoice:*" for "invoice:create").
   */
  private matchingGrants(
    accountGrants: Map<string, PermissionGrant>,
    permission: string,
  ): PermissionGrant[] {
    const matches: PermissionGrant[] = [];
    const exact = accountGrants.get(permission);
    if (exact) {
      matches.push(exact);
    }
    const wildcard = accountGrants.get("*");
    if (wildcard) {
      matches.push(wildcard);
    }
    const colonIndex = permission.indexOf(":");
    if (colonIndex > 0) {
      const prefix = `${permission.slice(0, colonIndex)}:*`;
      const prefixGrant = accountGrants.get(prefix);
      if (prefixGrant) {
        matches.push(prefixGrant);
      }
    }
    return matches;
  }
}
