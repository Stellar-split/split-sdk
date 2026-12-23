/**
 * Account linking — link, verify, inspect and unlink secondary Stellar
 * accounts to a primary account.
 *
 * Issue #1496
 */

/** Lifecycle state of an account link. */
export type AccountLinkStatus = "pending" | "verified" | "revoked";

/** A single link between a primary account and a secondary account. */
export interface AccountLink {
  /** Primary (owner) Stellar account. */
  primary: string;
  /** Secondary Stellar account being linked. */
  secondary: string;
  /** Current lifecycle state. */
  status: AccountLinkStatus;
  /** Opaque verification challenge issued when the link was created. */
  challenge: string;
  /** Epoch ms when the link was created. */
  createdAt: number;
  /** Epoch ms when the link was verified, if it has been. */
  verifiedAt?: number;
  /** Epoch ms when the link was revoked, if it has been. */
  revokedAt?: number;
}

/** Options for {@link AccountLinker}. */
export interface AccountLinkerOptions {
  /** Clock used for timestamps. Defaults to `Date.now`. */
  now?: () => number;
  /** Challenge generator. Defaults to a random hex string. */
  generateChallenge?: () => string;
  /** Maximum number of links a primary account may hold. Defaults to 10. */
  maxLinksPerPrimary?: number;
}

/** Error thrown for invalid account-link operations. */
export class AccountLinkError extends Error {
  constructor(
    message: string,
    readonly code:
      | "INVALID_ACCOUNT"
      | "SELF_LINK"
      | "ALREADY_LINKED"
      | "LINK_LIMIT"
      | "NOT_FOUND"
      | "INVALID_CHALLENGE"
      | "INVALID_STATE"
  ) {
    super(message);
    this.name = "AccountLinkError";
  }
}

const STELLAR_ACCOUNT_RE = /^G[A-Z2-7]{55}$/;

function isAccount(value: unknown): value is string {
  return typeof value === "string" && STELLAR_ACCOUNT_RE.test(value);
}

function defaultChallenge(): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } })
    .crypto;
  if (cryptoObj?.getRandomValues) {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * In-memory manager for account links. Links start `pending` and must be
 * verified with the challenge returned by {@link link} before they become
 * `verified`. Verified links can be revoked with {@link unlink}.
 */
export class AccountLinker {
  private readonly links = new Map<string, AccountLink>();
  private readonly now: () => number;
  private readonly generateChallenge: () => string;
  private readonly maxLinksPerPrimary: number;

  constructor(options: AccountLinkerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.generateChallenge = options.generateChallenge ?? defaultChallenge;
    this.maxLinksPerPrimary = options.maxLinksPerPrimary ?? 10;
  }

  private key(primary: string, secondary: string): string {
    return `${primary}:${secondary}`;
  }

  /**
   * Create a pending link from `primary` to `secondary` and return it along
   * with the challenge the secondary account must sign to verify.
   */
  link(primary: string, secondary: string): AccountLink {
    if (!isAccount(primary) || !isAccount(secondary)) {
      throw new AccountLinkError("Both accounts must be valid Stellar addresses", "INVALID_ACCOUNT");
    }
    if (primary === secondary) {
      throw new AccountLinkError("An account cannot link to itself", "SELF_LINK");
    }
    const existing = this.links.get(this.key(primary, secondary));
    if (existing && existing.status !== "revoked") {
      throw new AccountLinkError("Accounts are already linked", "ALREADY_LINKED");
    }
    const active = this.list(primary).filter((l) => l.status !== "revoked").length;
    if (active >= this.maxLinksPerPrimary) {
      throw new AccountLinkError("Primary account reached its link limit", "LINK_LIMIT");
    }
    const record: AccountLink = {
      primary,
      secondary,
      status: "pending",
      challenge: this.generateChallenge(),
      createdAt: this.now(),
    };
    this.links.set(this.key(primary, secondary), record);
    return { ...record };
  }

  /**
   * Verify a pending link by presenting the challenge issued at link time.
   * Returns the verified link.
   */
  verify(primary: string, secondary: string, challenge: string): AccountLink {
    const record = this.links.get(this.key(primary, secondary));
    if (!record) {
      throw new AccountLinkError("No link exists for these accounts", "NOT_FOUND");
    }
    if (record.status !== "pending") {
      throw new AccountLinkError(`Link is ${record.status}, not pending`, "INVALID_STATE");
    }
    if (challenge !== record.challenge) {
      throw new AccountLinkError("Challenge does not match", "INVALID_CHALLENGE");
    }
    record.status = "verified";
    record.verifiedAt = this.now();
    return { ...record };
  }

  /** Revoke a link (pending or verified). Returns the revoked link. */
  unlink(primary: string, secondary: string): AccountLink {
    const record = this.links.get(this.key(primary, secondary));
    if (!record) {
      throw new AccountLinkError("No link exists for these accounts", "NOT_FOUND");
    }
    if (record.status === "revoked") {
      throw new AccountLinkError("Link is already revoked", "INVALID_STATE");
    }
    record.status = "revoked";
    record.revokedAt = this.now();
    return { ...record };
  }

  /** Get a single link, or `undefined` if none exists. */
  get(primary: string, secondary: string): AccountLink | undefined {
    const record = this.links.get(this.key(primary, secondary));
    return record ? { ...record } : undefined;
  }

  /** List all links owned by `primary` (including revoked ones). */
  list(primary: string): AccountLink[] {
    const out: AccountLink[] = [];
    for (const record of this.links.values()) {
      if (record.primary === primary) out.push({ ...record });
    }
    return out;
  }

  /** List only verified links owned by `primary`. */
  listVerified(primary: string): AccountLink[] {
    return this.list(primary).filter((l) => l.status === "verified");
  }

  /** True when `primary` and `secondary` have a verified link. */
  isLinked(primary: string, secondary: string): boolean {
    return this.links.get(this.key(primary, secondary))?.status === "verified";
  }
}
