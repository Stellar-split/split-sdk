/**
 * Token burning — burn logic, verification, authorization and tracking.
 *
 * Issue #1504
 */

export interface BurnAuthorization {
  /** Address authorizing the burn (must match the token holder). */
  address: string;
  /** Whether the caller is authorized to burn on behalf of `address`. */
  authorized: boolean;
}

export interface BurnRequest {
  /** Token contract / asset identifier. */
  tokenId: string;
  /** Holder address whose balance is burned. */
  from: string;
  /** Amount to burn, in stroops (base units). */
  amount: bigint;
  /** Optional authorization proof. */
  authorization?: BurnAuthorization;
}

export interface BurnRecord {
  tokenId: string;
  from: string;
  amount: bigint;
  burnedAt: number;
  txHash?: string;
}

export interface BurnVerification {
  valid: boolean;
  reason?: string;
}

export class BurnAuthorizationError extends Error {
  constructor(message = "Burn authorization required") {
    super(message);
    this.name = "BurnAuthorizationError";
  }
}

export class BurnValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BurnValidationError";
  }
}

/** Validate a burn request before execution. */
export function validateBurnRequest(request: BurnRequest): BurnVerification {
  if (!request.tokenId || request.tokenId.trim() === "") {
    return { valid: false, reason: "tokenId is required" };
  }
  if (!request.from || request.from.trim() === "") {
    return { valid: false, reason: "from address is required" };
  }
  if (typeof request.amount !== "bigint") {
    return { valid: false, reason: "amount must be a bigint" };
  }
  if (request.amount <= 0n) {
    return { valid: false, reason: "amount must be greater than zero" };
  }
  return { valid: true };
}

/** Require explicit authorization for a burn. */
export function requireBurnAuthorization(request: BurnRequest): void {
  const auth = request.authorization;
  if (!auth || !auth.authorized) {
    throw new BurnAuthorizationError();
  }
  if (auth.address !== request.from) {
    throw new BurnAuthorizationError("Authorization address does not match holder");
  }
}

/** Verify a completed burn against the original request. */
export function verifyBurn(request: BurnRequest, record: BurnRecord | undefined): BurnVerification {
  if (!record) {
    return { valid: false, reason: "burn record not found" };
  }
  if (record.tokenId !== request.tokenId) {
    return { valid: false, reason: "tokenId mismatch" };
  }
  if (record.from !== request.from) {
    return { valid: false, reason: "holder mismatch" };
  }
  if (record.amount !== request.amount) {
    return { valid: false, reason: "amount mismatch" };
  }
  return { valid: true };
}

/** In-memory tracker for burn records. */
export class BurnTracker {
  private readonly records: BurnRecord[] = [];

  record(entry: BurnRecord): BurnRecord {
    this.records.push(entry);
    return entry;
  }

  all(): BurnRecord[] {
    return [...this.records];
  }

  byToken(tokenId: string): BurnRecord[] {
    return this.records.filter((r) => r.tokenId === tokenId);
  }

  totalBurned(tokenId: string): bigint {
    return this.byToken(tokenId).reduce((sum, r) => sum + r.amount, 0n);
  }
}

/**
 * Execute a burn: validate, authorize, record and verify.
 */
export function burnToken(
  request: BurnRequest,
  tracker: BurnTracker = new BurnTracker(),
  now: () => number = Date.now,
): BurnRecord {
  const validation = validateBurnRequest(request);
  if (!validation.valid) {
    throw new BurnValidationError(validation.reason ?? "invalid burn request");
  }
  requireBurnAuthorization(request);

  const record = tracker.record({
    tokenId: request.tokenId,
    from: request.from,
    amount: request.amount,
    burnedAt: now(),
  });

  const verification = verifyBurn(request, record);
  if (!verification.valid) {
    throw new BurnValidationError(verification.reason ?? "burn verification failed");
  }
  return record;
}
