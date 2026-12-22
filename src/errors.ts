/**
 * Typed error hierarchy for StellarSplit SDK.
 *
 * Maps known Soroban contract panic messages to structured subclasses
 * so callers can handle specific failure cases with instanceof checks.
 *
 * @example
 * ```ts
 * try {
 *   await client.pay(invoiceId, amount);
 * } catch (error) {
 *   if (error instanceof StellarSplitError) {
 *     console.error(error.code, error.context);
 *   }
 * }
 * ```
 */

/** Base class for all StellarSplit SDK errors. */
export class StellarSplitError extends Error {
  /** Unique error code for programmatic handling. */
  readonly code: string;
  /** Additional context for debugging. */
  readonly context?: Record<string, unknown>;
  /** The raw error string from the Soroban RPC, if available. */
  readonly raw?: string;

  constructor(
    message: string,
    code: string = "SDK_ERROR",
    context?: Record<string, unknown>,
    raw?: string
  ) {
    super(message);
    this.name = "StellarSplitError";
    this.code = code;
    this.context = context;
    this.raw = raw;
    // Maintain proper prototype chain in transpiled environments
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when the requested invoice does not exist on-chain. */
export class InvoiceNotFoundError extends StellarSplitError {
  /** Invoice identifier that could not be located. */
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(`Invoice not found: ${invoiceId}`, "INVOICE_NOT_FOUND", { invoiceId }, raw);
    this.name = "InvoiceNotFoundError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an operation requires the invoice to be Pending but it is not. */
export class InvoiceNotPendingError extends StellarSplitError {
  /** Invoice identifier that is not currently pending. */
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(
      `Invoice is not in Pending state: ${invoiceId}`,
      "INVOICE_NOT_PENDING",
      { invoiceId },
      raw
    );
    this.name = "InvoiceNotPendingError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a transaction is attempted after the invoice deadline has passed. */
export class DeadlinePassedError extends StellarSplitError {
  /** Invoice identifier whose deadline has passed. */
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(
      `Invoice deadline has passed: ${invoiceId}`,
      "DEADLINE_PASSED",
      { invoiceId },
      raw
    );
    this.name = "DeadlinePassedError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a payment amount exceeds the remaining unfunded balance. */
export class InsufficientBalanceError extends StellarSplitError {
  /** Invoice identifier being funded. */
  readonly invoiceId: string;
  /** Requested payment amount. */
  readonly amount: bigint;
  /** Remaining amount available to fund. */
  readonly remaining: bigint;

  constructor(invoiceId: string, amount: bigint = 0n, remaining: bigint = 0n, raw?: string) {
    super(
      `Insufficient balance: ${amount} exceeds remaining ${remaining} for invoice ${invoiceId}`,
      "INSUFFICIENT_BALANCE",
      { invoiceId, amount: (amount ?? 0n).toString(), remaining: (remaining ?? 0n).toString() },
      raw
    );
    this.name = "InsufficientBalanceError";
    this.invoiceId = invoiceId;
    this.amount = amount ?? 0n;
    this.remaining = remaining ?? 0n;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a payment amount exceeds the remaining unfunded balance (legacy alias). */
export class PaymentExceedsRemainingError extends InsufficientBalanceError {
  constructor(invoiceId: string, amount: bigint = 0n, remaining: bigint = 0n, raw?: string) {
    super(invoiceId, amount, remaining, raw);
    this.name = "PaymentExceedsRemainingError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an operation is attempted on a frozen (disputed/locked) invoice. */
export class InvoiceFrozenError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(`Invoice is frozen: ${invoiceId}`, "INVOICE_FROZEN", { invoiceId }, raw);
    this.name = "InvoiceFrozenError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an operation requires co-creator sign-off but the invoice does not require it. */
export class CoCreatorApprovalNotRequiredError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(
      `Invoice does not require co-creator sign-off: ${invoiceId}`,
      "CO_CREATOR_APPROVAL_NOT_REQUIRED",
      { invoiceId },
      raw
    );
    this.name = "CoCreatorApprovalNotRequiredError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when createInvoice is attempted without the required qualifying NFT. */
export class NftGateRequiredError extends StellarSplitError {
  readonly creatorAddress: string;
  readonly nftContractAddress: string | null;

  constructor(creatorAddress: string, nftContractAddress: string | null, raw?: string) {
    const contract = nftContractAddress ?? "unknown";
    super(
      `Creator ${creatorAddress} must hold a qualifying NFT from ${contract} to create invoices`,
      "NFT_GATE_REQUIRED",
      { creatorAddress, nftContractAddress: nftContractAddress ?? undefined },
      raw
    );
    this.name = "NftGateRequiredError";
    this.creatorAddress = creatorAddress;
    this.nftContractAddress = nftContractAddress;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when the wallet is not connected or not available. */
export class WalletNotConnectedError extends StellarSplitError {
  constructor(message: string = "Wallet is not connected", raw?: string) {
    super(message, "WALLET_NOT_CONNECTED", undefined, raw);
    this.name = "WalletNotConnectedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an RPC call fails. */
export class RpcError extends StellarSplitError {
  readonly statusCode?: number;
  readonly url?: string;

  constructor(
    message: string,
    statusCode?: number,
    url?: string,
    raw?: string
  ) {
    super(message, "RPC_ERROR", { statusCode, url }, raw);
    this.name = "RpcError";
    this.statusCode = statusCode;
    this.url = url;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a simulation or transaction fails due to contract error. */
export class ContractError extends StellarSplitError {
  readonly method?: string;
  readonly errorCode?: string;

  constructor(
    message: string,
    method?: string,
    errorCode?: string,
    raw?: string
  ) {
    super(message, "CONTRACT_ERROR", { method, errorCode }, raw);
    this.name = "ContractError";
    this.method = method;
    this.errorCode = errorCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when resolving a forward chain exceeds the maximum depth limit. */
export class ForwardChainTooDeepError extends StellarSplitError {
  readonly depth: number;
  readonly invoiceId: string;

  constructor(depth: number, invoiceId: string, raw?: string) {
    super(
      `Forward chain exceeded maximum depth of ${depth} at invoice ${invoiceId}`,
      "FORWARD_CHAIN_TOO_DEEP",
      { depth, invoiceId },
      raw
    );
    this.name = "ForwardChainTooDeepError";
    this.depth = depth;
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a prerequisite chain exceeds the maximum traversal depth. */
export class ChainTooDeepError extends StellarSplitError {
  readonly maxDepth: number;

  constructor(maxDepth: number, raw?: string) {
    super(
      `Prerequisite chain exceeded maximum depth of ${maxDepth}`,
      "CHAIN_TOO_DEEP",
      { maxDepth },
      raw
    );
    this.name = "ChainTooDeepError";
    this.maxDepth = maxDepth;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when the circuit breaker is open and requests are not allowed. */
export class CircuitOpenError extends StellarSplitError {
  constructor(context?: Record<string, unknown>) {
    super("Circuit breaker is open; requests are temporarily blocked", "CIRCUIT_OPEN", context);
    this.name = "CircuitOpenError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a forward chain contains a cycle. */
export class CircularForwardChainError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(
      `Circular forward chain detected at invoice: ${invoiceId}`,
      "CIRCULAR_FORWARD_CHAIN",
      { invoiceId },
      raw
    );
    this.name = "CircularForwardChainError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a prerequisite chain contains a cycle. */
export class CircularPrerequisiteError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(
      `Circular prerequisite chain detected at invoice: ${invoiceId}`,
      "CIRCULAR_PREREQUISITE",
      { invoiceId },
      raw
    );
    this.name = "CircularPrerequisiteError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an operation is attempted without proper authorization. */
export class UnauthorizedError extends StellarSplitError {
  constructor(message: string = "Unauthorized", raw?: string) {
    super(message, "UNAUTHORIZED", undefined, raw);
    this.name = "UnauthorizedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when validation fails for input data (e.g., template deserialization). */
export class ValidationError extends StellarSplitError {
  constructor(
    message: string,
    context?: Record<string, unknown>,
    code: string = "VALIDATION_ERROR"
  ) {
    super(message, code, context, message);
    this.name = "ValidationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a plugin with the same name is already registered. */
export class PluginAlreadyRegisteredError extends StellarSplitError {
  readonly pluginName: string;

  constructor(pluginName: string) {
    super(`Plugin "${pluginName}" is already registered.`, "PLUGIN_ALREADY_REGISTERED", { pluginName });
    this.name = "PluginAlreadyRegisteredError";
    this.pluginName = pluginName;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when batch size validation fails. */
export class InvalidBatchSizeError extends StellarSplitError {
  readonly expected: string;
  readonly actual: number;

  constructor(expected: string, actual: number) {
    super(`Invalid batch size: expected ${expected}, got ${actual}.`, "INVALID_BATCH_SIZE", { expected, actual });
    this.name = "InvalidBatchSizeError";
    this.expected = expected;
    this.actual = actual;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an invoice is not in Released status for receipt generation. */
export class InvoiceNotReleasedError extends StellarSplitError {
  readonly invoiceId: string;
  readonly status: string;

  constructor(invoiceId: string, status: string) {
    super(`Invoice ${invoiceId} is not in Released status (current: ${status}).`, "INVOICE_NOT_RELEASED", { invoiceId, status });
    this.name = "InvoiceNotReleasedError";
    this.invoiceId = invoiceId;
    this.status = status;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a transaction fails to submit. */
export class TransactionFailedError extends StellarSplitError {
  readonly txHash?: string;
  readonly errorResult?: string;

  constructor(message: string, txHash?: string, errorResult?: string) {
    super(message, "TRANSACTION_FAILED", { txHash, errorResult });
    this.name = "TransactionFailedError";
    this.txHash = txHash;
    this.errorResult = errorResult;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a transaction is not confirmed after submission. */
export class TransactionNotConfirmedError extends StellarSplitError {
  readonly status: string;

  constructor(status: string) {
    super(`Transaction not confirmed: ${status}`, "TRANSACTION_NOT_CONFIRMED", { status });
    this.name = "TransactionNotConfirmedError";
    this.status = status;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when simulation of a contract call fails. */
export class SimulationFailedError extends StellarSplitError {
  readonly method?: string;
  readonly error?: string;

  constructor(message: string, method?: string, error?: string) {
    super(message, "SIMULATION_FAILED", { method, error });
    this.name = "SimulationFailedError";
    this.method = method;
    this.error = error;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown by {@link DeployPipeline} when a WASM upload or contract
 * instantiation step keeps failing with `tx_bad_seq` after retrying with
 * a freshly-fetched sequence number.
 */
export class DeploySequenceError extends StellarSplitError {
  readonly step: string;
  readonly attempts: number;

  constructor(step: string, attempts: number) {
    super(
      `Deploy step "${step}" failed after ${attempts} sequence retries due to tx_bad_seq`,
      "DEPLOY_SEQUENCE_ERROR",
      { step, attempts }
    );
    this.name = "DeploySequenceError";
    this.step = step;
    this.attempts = attempts;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown by {@link WebhookAgent.deliver} when a webhook delivery has
 * exhausted its configured retry budget without a successful response.
 */
export class WebhookExhaustedError extends StellarSplitError {
  readonly url: string;
  readonly attempts: number;
  readonly lastError?: string;

  constructor(url: string, attempts: number, lastError?: string) {
    super(
      `Webhook delivery to ${url} failed after ${attempts} attempts${lastError ? `: ${lastError}` : ""}`,
      "WEBHOOK_EXHAUSTED",
      { url, attempts, lastError }
    );
    this.name = "WebhookExhaustedError";
    this.url = url;
    this.attempts = attempts;
    this.lastError = lastError;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when no return value is received from a contract call. */
export class NoReturnValueError extends StellarSplitError {
  readonly method: string;

  constructor(method: string) {
    super(`No return value from ${method}`, "NO_RETURN_VALUE", { method });
    this.name = "NoReturnValueError";
    this.method = method;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an unknown network is specified. */
export class UnknownNetworkError extends StellarSplitError {
  readonly network: string;

  constructor(network: string) {
    super(`Unknown network: ${network}`, "UNKNOWN_NETWORK", { network });
    this.name = "UnknownNetworkError";
    this.network = network;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when too few signatures are provided. */
export class InsufficientSignaturesError extends StellarSplitError {
  readonly provided: number;
  readonly required: number;

  constructor(provided: number, required: number) {
    super(
      `Insufficient signatures: ${provided} provided, ${required} required`,
      "INSUFFICIENT_SIGNATURES",
      { provided, required }
    );
    this.name = "InsufficientSignaturesError";
    this.provided = provided;
    this.required = required;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when the clone chain exceeds maximum depth. */
export class CloneChainTooDeepError extends StellarSplitError {
  readonly invoiceId?: string;

  constructor(invoiceId?: string) {
    const msg = invoiceId
      ? `Clone chain cycle detected at invoice ${invoiceId}`
      : "Clone chain depth exceeded";
    super(msg, "CLONE_CHAIN_TOO_DEEP", { invoiceId });
    this.name = "CloneChainTooDeepError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when no pending payout is found for a recipient. */
export class NoPendingPayoutError extends StellarSplitError {
  readonly recipient: string;
  readonly invoiceId: string;

  constructor(recipient: string, invoiceId: string) {
    super(`No pending payout for recipient ${recipient} on invoice ${invoiceId}`, "NO_PENDING_PAYOUT", {
      recipient,
      invoiceId,
    });
    this.name = "NoPendingPayoutError";
    this.recipient = recipient;
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when attestation parameters are invalid. */
export class InvalidAttestationError extends StellarSplitError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, "INVALID_ATTESTATION", context);
    this.name = "InvalidAttestationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when invoice flow fetcher is not registered. */
export class InvoiceFlowFetcherNotRegisteredError extends StellarSplitError {
  constructor() {
    super("Invoice flow fetcher has not been registered.", "FLOW_FETCHER_NOT_REGISTERED");
    this.name = "InvoiceFlowFetcherNotRegisteredError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when invoice fetcher is not registered. */
export class InvoiceFetcherNotRegisteredError extends StellarSplitError {
  constructor() {
    super("Invoice fetcher has not been registered.", "INVOICE_FETCHER_NOT_REGISTERED");
    this.name = "InvoiceFetcherNotRegisteredError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when LoadBalancer endpoint is not found. */
export class UnknownEndpointError extends StellarSplitError {
  readonly url: string;

  constructor(url: string) {
    super(`Unknown endpoint: ${url}`, "UNKNOWN_ENDPOINT", { url });
    this.name = "UnknownEndpointError";
    this.url = url;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when RPC is unavailable with no cached data. */
export class RpcUnavailableError extends StellarSplitError {
  readonly key: string;

  constructor(key: string) {
    super(`RPC unavailable and no cached data for key "${key}"`, "RPC_UNAVAILABLE", { key });
    this.name = "RpcUnavailableError";
    this.key = key;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when discovery fetch fails. */
export class DiscoveryFetchError extends StellarSplitError {
  readonly status: number;
  readonly statusText: string;

  constructor(status: number, statusText: string) {
    super(`Discovery fetch failed: ${status} ${statusText}`, "DISCOVERY_FETCH_FAILED", { status, statusText });
    this.name = "DiscoveryFetchError";
    this.status = status;
    this.statusText = statusText;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when payer address is required but not provided. */
export class PayerAddressRequiredError extends StellarSplitError {
  constructor() {
    super("payerAddress is required when generating receipt from a client", "PAYER_ADDRESS_REQUIRED");
    this.name = "PayerAddressRequiredError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a signer fails to sign a transaction. */
export class SignerFailedError extends StellarSplitError {
  readonly signer: string;
  readonly reason: string;

  constructor(signer: string, reason: string) {
    super(`Signer ${signer} failed to sign: ${reason}`, "SIGNER_FAILED", { signer, reason });
    this.name = "SignerFailedError";
    this.signer = signer;
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when at least one signer is required. */
export class NoSignerProvidedError extends StellarSplitError {
  constructor() {
    super("At least one signer required", "NO_SIGNER_PROVIDED");
    this.name = "NoSignerProvidedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when connection pool is improperly configured. */
export class ConnectionPoolConfigError extends StellarSplitError {
  readonly issue: string;

  constructor(issue: string) {
    super(`ConnectionPool: ${issue}`, "CONNECTION_POOL_CONFIG_ERROR", { issue });
    this.name = "ConnectionPoolConfigError";
    this.issue = issue;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when connection pool is already disposed. */
export class ConnectionPoolDisposedError extends StellarSplitError {
  constructor() {
    super("ConnectionPool has been disposed", "CONNECTION_POOL_DISPOSED");
    this.name = "ConnectionPoolDisposedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when search operation fails. */
export class SearchFailedError extends StellarSplitError {
  readonly query: string;

  constructor(query: string) {
    super(`Search failed: ${query}`, "SEARCH_FAILED", { query });
    this.name = "SearchFailedError";
    this.query = query;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when transaction status is not successful. */
export class TransactionNotSuccessfulError extends StellarSplitError {
  readonly status: string;

  constructor(status: string) {
    super(`Transaction not successful: ${status}`, "TRANSACTION_NOT_SUCCESSFUL", { status });
    this.name = "TransactionNotSuccessfulError";
    this.status = status;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when queue has failed. */
export class QueueFailedError extends StellarSplitError {
  constructor() {
    super("Queue has failed; cannot enqueue new operations", "QUEUE_FAILED");
    this.name = "QueueFailedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when export format is unknown. */
export class UnknownExportFormatError extends StellarSplitError {
  readonly format: string;

  constructor(format: string) {
    super(`Unknown export format: ${format}`, "UNKNOWN_EXPORT_FORMAT", { format });
    this.name = "UnknownExportFormatError";
    this.format = format;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a DEX quote operation fails. */
export class DexQuoteFailedError extends StellarSplitError {
  readonly context?: Record<string, unknown>;

  constructor(message: string, context?: Record<string, unknown>) {
    super(message, "DEX_QUOTE_FAILED", context);
    this.name = "DexQuoteFailedError";
    this.context = context;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when TTL extension operation fails. */
export class TtlExtensionFailedError extends StellarSplitError {
  constructor(message: string) {
    super(message, "TTL_EXTENSION_FAILED", undefined, message);
    this.name = "TtlExtensionFailedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when test harness is not initialized. */
export class TestHarnessNotInitializedError extends StellarSplitError {
  constructor() {
    super("Test harness not set up. Call setup() first.", "TEST_HARNESS_NOT_INITIALIZED");
    this.name = "TestHarnessNotInitializedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an unknown test wallet address is provided. */
export class UnknownTestWalletError extends StellarSplitError {
  readonly address: string;

  constructor(address: string) {
    super(`Unknown test wallet address: ${address}`, "UNKNOWN_TEST_WALLET", { address });
    this.name = "UnknownTestWalletError";
    this.address = address;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when relationship tracker is not initialized. */
export class RelationshipTrackerNotInitializedError extends StellarSplitError {
  constructor() {
    super("Call initRelationshipTracker() before trackRelationships().", "RELATIONSHIP_TRACKER_NOT_INITIALIZED");
    this.name = "RelationshipTrackerNotInitializedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when friendbot request fails. */
export class FriendbotFailedError extends StellarSplitError {
  readonly publicKey: string;
  readonly error: string;

  constructor(publicKey: string, error: string) {
    super(`Friendbot failed for ${publicKey}: ${error}`, "FRIENDBOT_FAILED", { publicKey, error });
    this.name = "FriendbotFailedError";
    this.publicKey = publicKey;
    this.error = error;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when dispute evidence bundle is missing required fields. */
export class DisputeEvidenceError extends StellarSplitError {
  constructor(message: string) {
    super(message, "DISPUTE_EVIDENCE_ERROR", undefined, message);
    this.name = "DisputeEvidenceError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when oracle price fetch fails. */
export class OraclePriceError extends StellarSplitError {
  constructor(message: string) {
    super(message, "ORACLE_PRICE_ERROR", undefined, message);
    this.name = "OraclePriceError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a token mint request fails validation or authorization. */
export class TokenMintError extends StellarSplitError {
  constructor(
    message: string,
    code: string = "TOKEN_MINT_ERROR",
    context?: Record<string, unknown>,
    raw?: string
  ) {
    super(message, code, context, raw);
    this.name = "TokenMintError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when Sep41 adapter unexpected return type. */
export class Sep41AdapterError extends StellarSplitError {
  constructor(message: string) {
    super(message, "SEP41_ADAPTER_ERROR", undefined, message);
    this.name = "Sep41AdapterError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a queued contract invocation exhausts its retry attempts. */
export class ContractRetryExhaustedError extends StellarSplitError {
  readonly attempts: number;

  constructor(attempts: number, lastError: unknown) {
    super(
      `Contract invocation retry exhausted after ${attempts} attempts`,
      "CONTRACT_RETRY_EXHAUSTED",
      { attempts, lastError: lastError instanceof Error ? lastError.message : String(lastError) }
    );
    this.name = "ContractRetryExhaustedError";
    this.attempts = attempts;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a line item's asset has no oracle price available for normalisation. */
export class UnsupportedLineItemAssetError extends StellarSplitError {
  readonly asset: string;

  constructor(asset: string) {
    super(
      `No oracle price available for line item asset: ${asset}`,
      "UNSUPPORTED_LINE_ITEM_ASSET",
      { asset }
    );
    this.name = "UnsupportedLineItemAssetError";
    this.asset = asset;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when tranche status check fails. */
export class TrancheProgressError extends StellarSplitError {
  constructor(message: string) {
    super(message, "TRANCHE_PROGRESS_ERROR", undefined, message);
    this.name = "TrancheProgressError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when refund grace period error occurs. */
export class RefundGraceError extends StellarSplitError {
  readonly invoiceId?: string;
  readonly reason: string;

  constructor(reason: string, invoiceId?: string) {
    super(`Refund grace error: ${reason}`, "REFUND_GRACE_ERROR", { invoiceId, reason });
    this.name = "RefundGraceError";
    this.invoiceId = invoiceId;
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a preflight check fails before the SDK attempts contract calls. */
export class PreflightError extends StellarSplitError {
  /** The endpoint URL the failing check targeted. */
  readonly url: string;
  /** Human-readable reason the check failed. */
  readonly reason: string;

  constructor(url: string, reason: string) {
    super(`Preflight check failed for ${url}: ${reason}`, "PREFLIGHT_ERROR", { url, reason });
    this.name = "PreflightError";
    this.url = url;
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when submitting a WaterfallPlan with an unsatisfied tier and `allowPartial` was not set. */
export class WaterfallInsufficientFundsError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, context?: Record<string, unknown>) {
    super(
      `Waterfall plan for invoice ${invoiceId} has one or more unsatisfied tiers; pass allowPartial: true to submit anyway`,
      "WATERFALL_INSUFFICIENT_FUNDS",
      { invoiceId, ...context },
    );
    this.name = "WaterfallInsufficientFundsError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isWaterfallInsufficientFundsError(err: unknown): err is WaterfallInsufficientFundsError {
  return err instanceof WaterfallInsufficientFundsError;
}

// ---------------------------------------------------------------------------
// Deadline-extension voting & invoice rating
// ---------------------------------------------------------------------------

/** Thrown when voting to extend a deadline from an address that has not contributed to the invoice. */
export class NotEligibleToVoteError extends StellarSplitError {
  readonly invoiceId: string;
  readonly payer: string;

  constructor(invoiceId: string, payer: string, context?: Record<string, unknown>) {
    super(
      `${payer} is not eligible to vote on invoice ${invoiceId}: no recorded contribution.`,
      "NOT_ELIGIBLE_TO_VOTE",
      { invoiceId, payer, ...context },
    );
    this.name = "NotEligibleToVoteError";
    this.invoiceId = invoiceId;
    this.payer = payer;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when rating an invoice that has not reached Released status. */
export class InvoiceNotReleasedForRatingError extends StellarSplitError {
  readonly invoiceId: string;
  readonly status: string;

  constructor(invoiceId: string, status: string, context?: Record<string, unknown>) {
    super(
      `Invoice ${invoiceId} cannot be rated until it is Released (current: ${status}).`,
      "INVOICE_NOT_RELEASED_FOR_RATING",
      { invoiceId, status, ...context },
    );
    this.name = "InvoiceNotReleasedForRatingError";
    this.invoiceId = invoiceId;
    this.status = status;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when the caller has already submitted a rating for the invoice. */
export class AlreadyRatedError extends StellarSplitError {
  readonly invoiceId: string;
  readonly payer: string;

  constructor(invoiceId: string, payer: string, context?: Record<string, unknown>) {
    super(
      `${payer} has already rated invoice ${invoiceId}.`,
      "ALREADY_RATED",
      { invoiceId, payer, ...context },
    );
    this.name = "AlreadyRatedError";
    this.invoiceId = invoiceId;
    this.payer = payer;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// #476 OperationBuilder errors
// ---------------------------------------------------------------------------

/**
 * Thrown when an operation envelope exceeds the maximum number of operations
 * (100) or the maximum base fee (10_000_000 stroops).
 */
export class EnvelopeLimitError extends StellarSplitError {
  readonly operationCount: number;
  readonly limit: number;

  constructor(operationCount: number, limit: number, raw?: string) {
    super(
      `Envelope exceeds limit: ${operationCount} operations (max ${limit})`,
      "ENVELOPE_LIMIT",
      { operationCount, limit },
      raw,
    );
    this.name = "EnvelopeLimitError";
    this.operationCount = operationCount;
    this.limit = limit;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isEnvelopeLimitError(err: unknown): err is EnvelopeLimitError {
  return err instanceof EnvelopeLimitError;
}

/**
 * Thrown when `.submit()` is called but the prior `.dryRun()` simulation
 * returned an error field from the RPC.
 */
export class DryRunFailedError extends StellarSplitError {
  readonly simulationError: string;

  constructor(simulationError: string, raw?: string) {
    super(
      `Dry-run simulation failed: ${simulationError}`,
      "DRY_RUN_FAILED",
      { simulationError },
      raw,
    );
    this.name = "DryRunFailedError";
    this.simulationError = simulationError;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isDryRunFailedError(err: unknown): err is DryRunFailedError {
  return err instanceof DryRunFailedError;
}

// ---------------------------------------------------------------------------
// #477 AccountSignerWeightCalculator errors
// ---------------------------------------------------------------------------

/**
 * Thrown when the provided signing keys do not meet the required threshold
 * weight for a Stellar multi-sig account.
 */
export class InsufficientSignerWeightError extends StellarSplitError {
  readonly provided: string[];
  readonly totalWeight: number;
  readonly required: number;

  constructor(
    provided: string[],
    totalWeight: number,
    required: number,
    raw?: string,
  ) {
    super(
      `Insufficient signer weight: ${totalWeight} < ${required} (required)`,
      "INSUFFICIENT_SIGNER_WEIGHT",
      { provided, totalWeight, required },
      raw,
    );
    this.name = "InsufficientSignerWeightError";
    this.provided = provided;
    this.totalWeight = totalWeight;
    this.required = required;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isInsufficientSignerWeightError(err: unknown): err is InsufficientSignerWeightError {
  return err instanceof InsufficientSignerWeightError;
}

// ---------------------------------------------------------------------------
// #478 PaymentDeduplicationFingerprinter errors
// ---------------------------------------------------------------------------

/**
 * Thrown when a payment fingerprint matches a recently submitted payment
 * within the configured deduplication window.
 */
export class DuplicatePaymentError extends StellarSplitError {
  readonly fingerprint: string;
  readonly existingTxHash: string;
  readonly submittedAt: number;

  constructor(fingerprint: string, existingTxHash: string, submittedAt: number, raw?: string) {
    super(
      `Duplicate payment detected (fingerprint: ${fingerprint}, existing tx: ${existingTxHash})`,
      "DUPLICATE_PAYMENT",
      { fingerprint, existingTxHash, submittedAt },
      raw,
    );
    this.name = "DuplicatePaymentError";
    this.fingerprint = fingerprint;
    this.existingTxHash = existingTxHash;
    this.submittedAt = submittedAt;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isDuplicatePaymentError(err: unknown): err is DuplicatePaymentError {
  return err instanceof DuplicatePaymentError;
}

// ---------------------------------------------------------------------------
// #479 LazyInitializer errors
// ---------------------------------------------------------------------------

/**
 * Thrown when the lazy RPC connection factory fails to connect.
 * All pending method calls awaiting initialization receive this error.
 * A retry after failure will re-attempt initialization.
 */
export class RpcConnectionError extends StellarSplitError {
  readonly url: string;

  constructor(url: string, cause?: string, raw?: string) {
    super(
      `RPC connection failed for ${url}${cause ? `: ${cause}` : ""}`,
      "RPC_CONNECTION_ERROR",
      { url, cause },
      raw,
    );
    this.name = "RpcConnectionError";
    this.url = url;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isRpcConnectionError(err: unknown): err is RpcConnectionError {
  return err instanceof RpcConnectionError;
}

/** Thrown when channel reconciliation fails. */
export class ChannelReconciliationError extends StellarSplitError {
  readonly reason: string;

  constructor(reason: string) {
    super(`Channel reconciliation failed: ${reason}`, "CHANNEL_RECONCILIATION_FAILED", { reason });
    this.name = "ChannelReconciliationError";
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Error message patterns from the Soroban contract
// ---------------------------------------------------------------------------

const ERROR_PATTERNS: Array<{
  pattern: RegExp;
  factory: (invoiceId: string, raw: string) => StellarSplitError;
}> = [
  {
    pattern: /not\.found|invoice.*does.*not.*exist|no.*invoice/i,
    factory: (id, raw) => new InvoiceNotFoundError(id, raw),
  },
  {
    pattern: /not.*pending|invalid.*status|wrong.*state/i,
    factory: (id, raw) => new InvoiceNotPendingError(id, raw),
  },
  {
    pattern: /deadline.*passed|expired|past.*deadline/i,
    factory: (id, raw) => new DeadlinePassedError(id, raw),
  },
  {
    pattern: /exceeds.*remaining|overpayment|amount.*too.*large|insufficient.*balance/i,
    factory: (id, raw) => {
      const match = raw.match(/(\d+)/);
      const amount = match ? BigInt(match[0]) : 0n;
      return new InsufficientBalanceError(id, amount, 0n, raw);
    },
  },
  {
    pattern: /frozen|disputed|locked/i,
    factory: (id, raw) => new InvoiceFrozenError(id, raw),
  },
  {
    pattern: /unauthorized|not.*authorized|admin.*only|forbidden/i,
    factory: (id, raw) => new UnauthorizedError(`Unauthorized: ${raw}`, raw),
  },
];

/**
 * Parse a raw Soroban error string and return the appropriate typed error.
 *
 * @param raw       - The raw error message from the RPC.
 * @param invoiceId - The invoice ID involved in the operation, if known.
 * @returns A typed StellarSplitError subclass, or a generic StellarSplitError.
 */
export function parseSorobanError(raw: string, invoiceId: string = ""): StellarSplitError {
  for (const { pattern, factory } of ERROR_PATTERNS) {
    if (pattern.test(raw)) {
      return factory(invoiceId, raw);
    }
  }
  return new StellarSplitError(raw, "SDK_ERROR", undefined, raw);
}

// ---------------------------------------------------------------------------
// Type guard helpers
// ---------------------------------------------------------------------------

export function isStellarSplitError(err: unknown): err is StellarSplitError {
  return err instanceof StellarSplitError;
}

export function isInvoiceNotFoundError(err: unknown): err is InvoiceNotFoundError {
  return err instanceof InvoiceNotFoundError;
}

export function isInvoiceNotPendingError(err: unknown): err is InvoiceNotPendingError {
  return err instanceof InvoiceNotPendingError;
}

export function isDeadlinePassedError(err: unknown): err is DeadlinePassedError {
  return err instanceof DeadlinePassedError;
}

export function isInsufficientBalanceError(err: unknown): err is InsufficientBalanceError {
  return err instanceof InsufficientBalanceError;
}

export function isPaymentExceedsRemainingError(err: unknown): err is PaymentExceedsRemainingError {
  return err instanceof PaymentExceedsRemainingError;
}

export function isInvoiceFrozenError(err: unknown): err is InvoiceFrozenError {
  return err instanceof InvoiceFrozenError;
}

export function isCoCreatorApprovalNotRequiredError(
  err: unknown
): err is CoCreatorApprovalNotRequiredError {
  return err instanceof CoCreatorApprovalNotRequiredError;
}

export function isValidationError(err: unknown): err is ValidationError {
  return err instanceof ValidationError;
}

export function isNftGateRequiredError(err: unknown): err is NftGateRequiredError {
  return err instanceof NftGateRequiredError;
}

export function isWalletNotConnectedError(err: unknown): err is WalletNotConnectedError {
  return err instanceof WalletNotConnectedError;
}

export function isRpcError(err: unknown): err is RpcError {
  return err instanceof RpcError;
}

export function isContractError(err: unknown): err is ContractError {
  return err instanceof ContractError;
}

export function isForwardChainTooDeepError(err: unknown): err is ForwardChainTooDeepError {
  return err instanceof ForwardChainTooDeepError;
}

export function isChainTooDeepError(err: unknown): err is ChainTooDeepError {
  return err instanceof ChainTooDeepError;
}

export function isCircularPrerequisiteError(err: unknown): err is CircularPrerequisiteError {
  return err instanceof CircularPrerequisiteError;
}

export function isUnauthorizedError(err: unknown): err is UnauthorizedError {
  return err instanceof UnauthorizedError;
}

export function isCircuitOpenError(err: unknown): err is CircuitOpenError {
  return err instanceof CircuitOpenError;
}

export function isCircularForwardChainError(err: unknown): err is CircularForwardChainError {
  return err instanceof CircularForwardChainError;
}

export function isPluginAlreadyRegisteredError(err: unknown): err is PluginAlreadyRegisteredError {
  return err instanceof PluginAlreadyRegisteredError;
}

export function isInvalidBatchSizeError(err: unknown): err is InvalidBatchSizeError {
  return err instanceof InvalidBatchSizeError;
}

export function isInvoiceNotReleasedError(err: unknown): err is InvoiceNotReleasedError {
  return err instanceof InvoiceNotReleasedError;
}

export function isTransactionFailedError(err: unknown): err is TransactionFailedError {
  return err instanceof TransactionFailedError;
}

export function isTransactionNotConfirmedError(err: unknown): err is TransactionNotConfirmedError {
  return err instanceof TransactionNotConfirmedError;
}

export function isSimulationFailedError(err: unknown): err is SimulationFailedError {
  return err instanceof SimulationFailedError;
}

export function isNoReturnValueError(err: unknown): err is NoReturnValueError {
  return err instanceof NoReturnValueError;
}

export function isUnknownNetworkError(err: unknown): err is UnknownNetworkError {
  return err instanceof UnknownNetworkError;
}

export function isInsufficientSignaturesError(err: unknown): err is InsufficientSignaturesError {
  return err instanceof InsufficientSignaturesError;
}

export function isUnsupportedLineItemAssetError(err: unknown): err is UnsupportedLineItemAssetError {
  return err instanceof UnsupportedLineItemAssetError;
}

export function isContractRetryExhaustedError(err: unknown): err is ContractRetryExhaustedError {
  return err instanceof ContractRetryExhaustedError;
}

export function isCloneChainTooDeepError(err: unknown): err is CloneChainTooDeepError {
  return err instanceof CloneChainTooDeepError;
}

export function isNoPendingPayoutError(err: unknown): err is NoPendingPayoutError {
  return err instanceof NoPendingPayoutError;
}

export function isInvalidAttestationError(err: unknown): err is InvalidAttestationError {
  return err instanceof InvalidAttestationError;
}

export function isInvoiceFlowFetcherNotRegisteredError(err: unknown): err is InvoiceFlowFetcherNotRegisteredError {
  return err instanceof InvoiceFlowFetcherNotRegisteredError;
}

export function isInvoiceFetcherNotRegisteredError(err: unknown): err is InvoiceFetcherNotRegisteredError {
  return err instanceof InvoiceFetcherNotRegisteredError;
}

export function isUnknownEndpointError(err: unknown): err is UnknownEndpointError {
  return err instanceof UnknownEndpointError;
}

export function isRpcUnavailableError(err: unknown): err is RpcUnavailableError {
  return err instanceof RpcUnavailableError;
}

export function isDiscoveryFetchError(err: unknown): err is DiscoveryFetchError {
  return err instanceof DiscoveryFetchError;
}

export function isPayerAddressRequiredError(err: unknown): err is PayerAddressRequiredError {
  return err instanceof PayerAddressRequiredError;
}

export function isSignerFailedError(err: unknown): err is SignerFailedError {
  return err instanceof SignerFailedError;
}

export function isNoSignerProvidedError(err: unknown): err is NoSignerProvidedError {
  return err instanceof NoSignerProvidedError;
}

export function isConnectionPoolConfigError(err: unknown): err is ConnectionPoolConfigError {
  return err instanceof ConnectionPoolConfigError;
}

export function isConnectionPoolDisposedError(err: unknown): err is ConnectionPoolDisposedError {
  return err instanceof ConnectionPoolDisposedError;
}

export function isSearchFailedError(err: unknown): err is SearchFailedError {
  return err instanceof SearchFailedError;
}

export function isTransactionNotSuccessfulError(err: unknown): err is TransactionNotSuccessfulError {
  return err instanceof TransactionNotSuccessfulError;
}

export function isQueueFailedError(err: unknown): err is QueueFailedError {
  return err instanceof QueueFailedError;
}

export function isUnknownExportFormatError(err: unknown): err is UnknownExportFormatError {
  return err instanceof UnknownExportFormatError;
}

export function isDexQuoteFailedError(err: unknown): err is DexQuoteFailedError {
  return err instanceof DexQuoteFailedError;
}

export function isTtlExtensionFailedError(err: unknown): err is TtlExtensionFailedError {
  return err instanceof TtlExtensionFailedError;
}

export function isTestHarnessNotInitializedError(err: unknown): err is TestHarnessNotInitializedError {
  return err instanceof TestHarnessNotInitializedError;
}

export function isUnknownTestWalletError(err: unknown): err is UnknownTestWalletError {
  return err instanceof UnknownTestWalletError;
}

export function isRelationshipTrackerNotInitializedError(err: unknown): err is RelationshipTrackerNotInitializedError {
  return err instanceof RelationshipTrackerNotInitializedError;
}

export function isFriendbotFailedError(err: unknown): err is FriendbotFailedError {
  return err instanceof FriendbotFailedError;
}

export function isDisputeEvidenceError(err: unknown): err is DisputeEvidenceError {
  return err instanceof DisputeEvidenceError;
}

export function isOraclePriceError(err: unknown): err is OraclePriceError {
  return err instanceof OraclePriceError;
}

export function isSep41AdapterError(err: unknown): err is Sep41AdapterError {
  return err instanceof Sep41AdapterError;
}

export function isTokenMintError(err: unknown): err is TokenMintError {
  return err instanceof TokenMintError;
}

export function isTrancheProgressError(err: unknown): err is TrancheProgressError {
  return err instanceof TrancheProgressError;
}

export function isRefundGraceError(err: unknown): err is RefundGraceError {
  return err instanceof RefundGraceError;
}

export function isPreflightError(err: unknown): err is PreflightError {
  return err instanceof PreflightError;
}

export function isChannelReconciliationError(err: unknown): err is ChannelReconciliationError {
  return err instanceof ChannelReconciliationError;
}

/** Thrown when a request exceeds its configured timeout. */
export class RequestTimeoutError extends StellarSplitError {
  readonly method: string;
  readonly timeoutMs: number;

  constructor(method: string, timeoutMs: number) {
    super(
      `Request timed out after ${timeoutMs}ms (method: ${method})`,
      "REQUEST_TIMEOUT",
      { method, timeoutMs }
    );
    this.name = "RequestTimeoutError";
    this.method = method;
    this.timeoutMs = timeoutMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isRequestTimeoutError(err: unknown): err is RequestTimeoutError {
  return err instanceof RequestTimeoutError;
}

/** Thrown when a new write request is attempted during graceful shutdown. */
export class ShutdownInProgressError extends StellarSplitError {
  constructor(message: string = "SDK shutdown is in progress; new transaction submissions are disabled") {
    super(message, "SHUTDOWN_IN_PROGRESS");
    this.name = "ShutdownInProgressError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isShutdownInProgressError(err: unknown): err is ShutdownInProgressError {
  return err instanceof ShutdownInProgressError;
}

/** Thrown when graceful shutdown times out while requests are still pending. */
export class GracefulShutdownTimeoutError extends StellarSplitError {
  readonly signal: string;
  readonly timeoutMs: number;
  readonly pendingRequests: Array<{ id: string; method: string; startedAt: number }>;

  constructor(
    signal: string,
    timeoutMs: number,
    pendingRequests: Array<{ id: string; method: string; startedAt: number }>,
  ) {
    super(
      `Graceful shutdown timed out after ${timeoutMs}ms while handling ${signal}`,
      "GRACEFUL_SHUTDOWN_TIMEOUT",
      {
        signal,
        timeoutMs,
        pendingRequests,
      },
    );
    this.name = "GracefulShutdownTimeoutError";
    this.signal = signal;
    this.timeoutMs = timeoutMs;
    this.pendingRequests = pendingRequests;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isGracefulShutdownTimeoutError(
  err: unknown,
): err is GracefulShutdownTimeoutError {
  return err instanceof GracefulShutdownTimeoutError;
}

/** Thrown when too many concurrent invoice subscriptions are created. */
export class TooManySubscriptionsError extends StellarSplitError {
  constructor(maxSubscriptions: number = 10) {
    super(
      `Maximum concurrent subscriptions (${maxSubscriptions}) exceeded`,
      "TOO_MANY_SUBSCRIPTIONS",
      { maxSubscriptions }
    );
    this.name = "TooManySubscriptionsError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isTooManySubscriptionsError(err: unknown): err is TooManySubscriptionsError {
  return err instanceof TooManySubscriptionsError;
}

/**
 * Thrown when an admin operation is attempted without a valid authorized admin
 * keypair, or when the supplied keypair's public key does not match the
 * expected admin address.
 */
export class AdminOperationError extends StellarSplitError {
  /** The admin address that was checked. */
  readonly adminAddress: string;

  constructor(message: string, adminAddress: string) {
    super(message, "ADMIN_OPERATION_ERROR", { adminAddress }, message);
    this.name = "AdminOperationError";
    this.adminAddress = adminAddress;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isAdminOperationError(err: unknown): err is AdminOperationError {
  return err instanceof AdminOperationError;
}

// ---------------------------------------------------------------------------
// Confidential Payment Errors (Pedersen Commitments)
// ---------------------------------------------------------------------------

/** Thrown when Pedersen commitment generation fails. */
export class CommitmentGenerationError extends StellarSplitError {
  constructor(message: string) {
    super(message, "COMMITMENT_GENERATION_ERROR", undefined, message);
    this.name = "CommitmentGenerationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isCommitmentGenerationError(err: unknown): err is CommitmentGenerationError {
  return err instanceof CommitmentGenerationError;
}

/** Thrown when blinding factor storage operation fails. */
export class BlindingFactorStorageError extends StellarSplitError {
  readonly invoiceId?: string;

  constructor(message: string, invoiceId?: string) {
    super(message, "BLINDING_FACTOR_STORAGE_ERROR", { invoiceId }, message);
    this.name = "BlindingFactorStorageError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isBlindingFactorStorageError(err: unknown): err is BlindingFactorStorageError {
  return err instanceof BlindingFactorStorageError;
}

/** Thrown when blinding factor is not found for an invoice. */
export class BlindingFactorNotFoundError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string) {
    super(
      `Blinding factor not found for invoice: ${invoiceId}`,
      "BLINDING_FACTOR_NOT_FOUND",
      { invoiceId }
    );
    this.name = "BlindingFactorNotFoundError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isBlindingFactorNotFoundError(err: unknown): err is BlindingFactorNotFoundError {
  return err instanceof BlindingFactorNotFoundError;
}

/** Thrown when blinding factor decryption fails. */
export class BlindingFactorDecryptionError extends StellarSplitError {
  readonly invoiceId?: string;

  constructor(message: string, invoiceId?: string) {
    super(message, "BLINDING_FACTOR_DECRYPTION_ERROR", { invoiceId }, message);
    this.name = "BlindingFactorDecryptionError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isBlindingFactorDecryptionError(err: unknown): err is BlindingFactorDecryptionError {
  return err instanceof BlindingFactorDecryptionError;
}

// ---------------------------------------------------------------------------
// IPFS-related errors
// ---------------------------------------------------------------------------

/** Thrown when IPFS pinning operation fails. */
export class IPFSPinError extends StellarSplitError {
  readonly url?: string;

  constructor(message: string, url?: string) {
    super(message, "IPFS_PIN_ERROR", { url }, message);
    this.name = "IPFSPinError";
    this.url = url;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isIPFSPinError(err: unknown): err is IPFSPinError {
  return err instanceof IPFSPinError;
}

/** Thrown when IPFS content fetch fails. */
export class IPFSFetchError extends StellarSplitError {
  readonly cid: string;

  constructor(message: string, cid: string) {
    super(message, "IPFS_FETCH_ERROR", { cid }, message);
    this.name = "IPFSFetchError";
    this.cid = cid;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isIPFSFetchError(err: unknown): err is IPFSFetchError {
  return err instanceof IPFSFetchError;
}

/** Thrown when CID verification detects tampered or mismatched content. */
export class CIDMismatchError extends StellarSplitError {
  readonly expectedCID: string;
  readonly computedCID?: string;

  constructor(expectedCID: string, computedCID?: string) {
    const msg = computedCID
      ? `CID mismatch: expected ${expectedCID}, got ${computedCID}`
      : `CID mismatch: content does not match ${expectedCID}`;
    super(msg, "CID_MISMATCH", { expectedCID, computedCID }, msg);
    this.name = "CIDMismatchError";
    this.expectedCID = expectedCID;
    this.computedCID = computedCID;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isCIDMismatchError(err: unknown): err is CIDMismatchError {
  return err instanceof CIDMismatchError;
}

/** Thrown when IPFS configuration is invalid or missing. */
export class IPFSConfigError extends StellarSplitError {
  constructor(message: string) {
    super(message, "IPFS_CONFIG_ERROR", undefined, message);
    this.name = "IPFSConfigError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class PassphraseMismatchError extends StellarSplitError {
  constructor(configured: string, reported: string) {
    super(
      `Network Passphrase Mismatch: Configured [${configured}] but RPC node reported [${reported}].`,
      "PASSPHRASE_MISMATCH",
      { configured, reported }
    );
    this.name = "PassphraseMismatchError";
  }
}

/**
 * Thrown when the passphrase of the requested network preset does not match the
 * passphrase reported by the live Soroban RPC endpoint, so the switch is
 * rejected and the client stays on its current network.
 *
 * Carries both sides of the comparison so callers can surface them without
 * parsing the message: `expected` is the preset passphrase and `actual` is what
 * the RPC node reported.
 */
export class NetworkMismatchError extends StellarSplitError {
  /** The passphrase configured by the requested network preset. */
  readonly expected: string;
  /** The passphrase reported by the live RPC endpoint. */
  readonly actual: string;

  constructor(expected: string, actual: string) {
    super(
      `Network passphrase mismatch: expected [${expected}] but the RPC node reported [${actual}].`,
      "NETWORK_MISMATCH",
      { expected, actual }
    );
    this.name = "NetworkMismatchError";
    this.expected = expected;
    this.actual = actual;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isNetworkMismatchError(err: unknown): err is NetworkMismatchError {
  return err instanceof NetworkMismatchError;
}

// ---------------------------------------------------------------------------
// Sequence cache errors
// ---------------------------------------------------------------------------

/** Thrown when the sequence cache fails to fetch an account from Horizon. */
export class SequenceCacheError extends StellarSplitError {
  readonly accountId: string;

  constructor(message: string, accountId: string) {
    super(message, "SEQUENCE_CACHE_ERROR", { accountId }, message);
    this.name = "SequenceCacheError";
    this.accountId = accountId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isSequenceCacheError(err: unknown): err is SequenceCacheError {
  return err instanceof SequenceCacheError;
}

/** Thrown when a SEQUENCE_NUMBER_TOO_OLD error is detected at submission time. */
export class SequenceNumberTooOldError extends StellarSplitError {
  readonly accountId: string;
  readonly cachedSequence: bigint;

  constructor(accountId: string, cachedSequence: bigint) {
    super(
      `Sequence number too old for ${accountId} (cached: ${cachedSequence})`,
      "SEQUENCE_NUMBER_TOO_OLD",
      { accountId, cachedSequence: cachedSequence.toString() },
    );
    this.name = "SequenceNumberTooOldError";
    this.accountId = accountId;
    this.cachedSequence = cachedSequence;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isSequenceNumberTooOldError(err: unknown): err is SequenceNumberTooOldError {
  return err instanceof SequenceNumberTooOldError;
}

// ---------------------------------------------------------------------------
// Path router errors
// ---------------------------------------------------------------------------

/** Thrown when no DEX path could be found between two assets. */
export class PathNotFoundError extends StellarSplitError {
  readonly sourceAsset: string;
  readonly destAsset: string;
  readonly amount: bigint;

  constructor(sourceAsset: string, destAsset: string, amount: bigint) {
    super(
      `No DEX path found from ${sourceAsset} to ${destAsset} for amount ${amount}`,
      "PATH_NOT_FOUND",
      { sourceAsset, destAsset, amount: amount.toString() },
    );
    this.name = "PathNotFoundError";
    this.sourceAsset = sourceAsset;
    this.destAsset = destAsset;
    this.amount = amount;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPathNotFoundError(err: unknown): err is PathNotFoundError {
  return err instanceof PathNotFoundError;
}

/** Thrown when the path router encounters an unexpected error. */
export class PathRouterError extends StellarSplitError {
  constructor(message: string) {
    super(message, "PATH_ROUTER_ERROR", undefined, message);
    this.name = "PathRouterError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPathRouterError(err: unknown): err is PathRouterError {
  return err instanceof PathRouterError;
}

// ---------------------------------------------------------------------------
// Offer tracker errors
// ---------------------------------------------------------------------------

/** Thrown when offer tracking or cancellation fails. */
export class OfferTrackingError extends StellarSplitError {
  constructor(message: string) {
    super(message, "OFFER_TRACKING_ERROR", undefined, message);
    this.name = "OfferTrackingError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isOfferTrackingError(err: unknown): err is OfferTrackingError {
  return err instanceof OfferTrackingError;
}

// ---------------------------------------------------------------------------
// Claimable balance lifecycle errors
// ---------------------------------------------------------------------------

/** Thrown when claimable balance lifecycle operations fail. */
export class ClaimableBalanceLifecycleError extends StellarSplitError {
  readonly balanceId: string;

  constructor(message: string, balanceId: string) {
    super(message, "CLAIMABLE_BALANCE_LIFECYCLE_ERROR", { balanceId }, message);
    this.name = "ClaimableBalanceLifecycleError";
    this.balanceId = balanceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isClaimableBalanceLifecycleError(err: unknown): err is ClaimableBalanceLifecycleError {
  return err instanceof ClaimableBalanceLifecycleError;
}

export function isIPFSConfigError(err: unknown): err is IPFSConfigError {
  return err instanceof IPFSConfigError;
}

// ---------------------------------------------------------------------------
// AMM Calculator errors
// ---------------------------------------------------------------------------

/**
 * Thrown when swap input exceeds a configurable ratio of pool reserves,
 * or when pool reserves are zero / insufficient.
 */
export class InsufficientLiquidityError extends StellarSplitError {
  readonly reserveAmount: string;
  readonly inputAmount: string;

  constructor(message: string, reserveAmount: string, inputAmount: string) {
    super(message, "INSUFFICIENT_LIQUIDITY", { reserveAmount, inputAmount }, message);
    this.name = "InsufficientLiquidityError";
    this.reserveAmount = reserveAmount;
    this.inputAmount = inputAmount;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isInsufficientLiquidityError(err: unknown): err is InsufficientLiquidityError {
  return err instanceof InsufficientLiquidityError;
}

// ---------------------------------------------------------------------------
// Timeout Escalation errors
// ---------------------------------------------------------------------------

/**
 * Thrown when the `abort` escalation step fires, cancelling the payment.
 */
export class PaymentEscalationAbortError extends StellarSplitError {
  readonly invoiceId: string;
  readonly remainingMs: number;

  constructor(invoiceId: string, remainingMs: number) {
    super(
      `Payment escalation aborted for invoice ${invoiceId} with ${remainingMs}ms remaining`,
      "PAYMENT_ESCALATION_ABORT",
      { invoiceId, remainingMs }
    );
    this.name = "PaymentEscalationAbortError";
    this.invoiceId = invoiceId;
    this.remainingMs = remainingMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPaymentEscalationAbortError(err: unknown): err is PaymentEscalationAbortError {
  return err instanceof PaymentEscalationAbortError;
}

// ---------------------------------------------------------------------------
// Recipient Deduplicator errors
// ---------------------------------------------------------------------------

/**
 * Thrown when duplicate recipient account IDs are detected in `reject` mode.
 */
export class DuplicateRecipientError extends StellarSplitError {
  readonly duplicateAddresses: string[];

  constructor(duplicateAddresses: string[]) {
    super(
      `Duplicate recipient addresses detected: ${duplicateAddresses.join(", ")}`,
      "DUPLICATE_RECIPIENT",
      { duplicateAddresses }
    );
    this.name = "DuplicateRecipientError";
    this.duplicateAddresses = duplicateAddresses;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isDuplicateRecipientError(err: unknown): err is DuplicateRecipientError {
  return err instanceof DuplicateRecipientError;
}

// ---------------------------------------------------------------------------
// Horizon Error Classification Types
// ---------------------------------------------------------------------------

/** Structured classification of a Horizon transaction/operation result code. */
export interface HorizonErrorClassification {
  /** The primary result code string. */
  code: string;
  /** Whether the error is safe to retry. */
  isRetryable: boolean;
  /** Severity level of the error. */
  severity: "low" | "medium" | "high" | "critical" | "unknown";
  /** Human-readable description of what went wrong. */
  description: string;
  /** Recommended action for the caller to take. */
  suggestedAction: string;
  /** The specific operation result code, if available. */
  operationCode?: string;
}

/**
 * Wraps a classified Horizon error with the structured classification.
 */
export class ClassifiedHorizonError extends StellarSplitError {
  readonly classification: HorizonErrorClassification;

  constructor(
    message: string,
    classification: HorizonErrorClassification
  ) {
    super(message, "CLASSIFIED_HORIZON_ERROR", { classification });
    this.name = "ClassifiedHorizonError";
    this.classification = classification;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isClassifiedHorizonError(err: unknown): err is ClassifiedHorizonError {
  return err instanceof ClassifiedHorizonError;
}

// ---------------------------------------------------------------------------
// Account Data Entry errors
// ---------------------------------------------------------------------------

/**
 * Thrown when an account data entry key/value exceeds the 64-byte Stellar
 * protocol limit, or when adding a new key would exceed the 64-entry cap.
 */
export class DataEntryValidationError extends StellarSplitError {
  readonly reason: string;

  constructor(reason: string, context?: Record<string, unknown>) {
    super(`Account data entry validation failed: ${reason}`, "DATA_ENTRY_VALIDATION_ERROR", context);
    this.name = "DataEntryValidationError";
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isDataEntryValidationError(err: unknown): err is DataEntryValidationError {
  return err instanceof DataEntryValidationError;
}

// ---------------------------------------------------------------------------
// Preflight / fee-bump / integrity errors (consumed by preflightChecker,
// feeBumpBuilder, splitRollbackCoordinator, invoiceMetadataValidator, etc.)
// ---------------------------------------------------------------------------

/** Thrown when an invoice has already expired at payment-preflight time. */
export class PaymentExpiredError extends StellarSplitError {
  readonly invoiceId: string;
  readonly expiresAt: number;

  constructor(invoiceId: string, expiresAt: number) {
    super(`Invoice ${invoiceId} expired at ${expiresAt}`, "PAYMENT_EXPIRED", {
      invoiceId,
      expiresAt,
    });
    this.name = "PaymentExpiredError";
    this.invoiceId = invoiceId;
    this.expiresAt = expiresAt;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a sponsor account lacks the reserve to cover new ledger entries. */
export class InsufficientSponsorReserveError extends StellarSplitError {
  readonly sponsorAddress: string;
  readonly availableStroops: bigint;
  readonly requiredStroops: bigint;
  readonly newEntryCount: number;

  constructor(
    sponsorAddress: string,
    availableStroops: bigint,
    requiredStroops: bigint,
    newEntryCount: number,
  ) {
    super(
      `Sponsor ${sponsorAddress} has insufficient reserve: ${availableStroops} available, ${requiredStroops} required for ${newEntryCount} new entries`,
      "INSUFFICIENT_SPONSOR_RESERVE",
      { sponsorAddress, availableStroops: availableStroops.toString(), requiredStroops: requiredStroops.toString(), newEntryCount },
    );
    this.name = "InsufficientSponsorReserveError";
    this.sponsorAddress = sponsorAddress;
    this.availableStroops = availableStroops;
    this.requiredStroops = requiredStroops;
    this.newEntryCount = newEntryCount;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an account's trustline has been frozen by the asset issuer. */
export class AccountFrozenError extends StellarSplitError {
  readonly accountId: string;
  readonly assetCode: string;

  constructor(accountId: string, assetCode: string, raw?: string) {
    super(
      `Account ${accountId} is frozen for asset ${assetCode}`,
      "ACCOUNT_FROZEN",
      { accountId, assetCode },
      raw
    );
    this.name = "AccountFrozenError";
    this.accountId = accountId;
    this.assetCode = assetCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an account is permanently locked out of authorization (auth_immutable without auth). */
export class AccountLockedError extends StellarSplitError {
  readonly accountId: string;
  readonly assetCode: string;

  constructor(accountId: string, assetCode: string, raw?: string) {
    super(
      `Account ${accountId} is locked for asset ${assetCode}`,
      "ACCOUNT_LOCKED",
      { accountId, assetCode },
      raw
    );
    this.name = "AccountLockedError";
    this.accountId = accountId;
    this.assetCode = assetCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a fee-bump inner transaction is not a v1 transaction. */
export class InvalidTransactionTypeError extends StellarSplitError {
  readonly typeName: string;

  constructor(typeName: string) {
    super(`Invalid transaction type: ${typeName}`, "INVALID_TRANSACTION_TYPE", {
      typeName,
    });
    this.name = "InvalidTransactionTypeError";
    this.typeName = typeName;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a rollback is requested for an unknown split id/leg. */
export class UnknownSplitError extends StellarSplitError {
  readonly splitId: string;

  constructor(splitId: string) {
    super(`Unknown split: ${splitId}`, "UNKNOWN_SPLIT", { splitId });
    this.name = "UnknownSplitError";
    this.splitId = splitId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when invoice metadata fails validation (ajv-style error list). */
export class MetadataValidationError extends StellarSplitError {
  readonly errors: unknown[];

  constructor(errors: unknown[]) {
    super(
      `Invoice metadata validation failed with ${errors.length} error(s)`,
      "METADATA_VALIDATION",
      { count: errors.length },
    );
    this.name = "MetadataValidationError";
    this.errors = errors;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an invoice's content hash diverges from its declared hash. */
export class InvoiceIntegrityError extends StellarSplitError {
  readonly invoiceId: string;
  readonly expectedHash: string;
  readonly computedHash: string;

  constructor(invoiceId: string, expectedHash: string, computedHash: string) {
    super(
      `Invoice ${invoiceId} integrity check failed: declared hash ${expectedHash} does not match computed ${computedHash}`,
      "INVOICE_INTEGRITY",
      { invoiceId, expectedHash, computedHash },
    );
    this.name = "InvoiceIntegrityError";
    this.invoiceId = invoiceId;
    this.expectedHash = expectedHash;
    this.computedHash = computedHash;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an approval workflow exceeds its configured timeout. */
export class ApprovalTimeoutError extends StellarSplitError {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`Approval workflow timed out after ${timeoutMs} ms`, "APPROVAL_TIMEOUT", {
      timeoutMs,
    });
    this.name = "ApprovalTimeoutError";
    this.timeoutMs = timeoutMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isApprovalTimeoutError(err: unknown): err is ApprovalTimeoutError {
  return err instanceof ApprovalTimeoutError;
}

/** Thrown when a transaction is not confirmed within the finality wait budget. */
export class FinalityTimeoutError extends StellarSplitError {
  readonly txHash: string;
  readonly maxWaitMs: number;

  constructor(txHash: string, maxWaitMs: number) {
    super(
      `Transaction ${txHash} not confirmed within ${maxWaitMs} ms`,
      "FINALITY_TIMEOUT",
      { txHash, maxWaitMs },
    );
    this.name = "FinalityTimeoutError";
    this.txHash = txHash;
    this.maxWaitMs = maxWaitMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isFinalityTimeoutError(err: unknown): err is FinalityTimeoutError {
  return err instanceof FinalityTimeoutError;
}

/** Thrown when a path query is malformed (missing/invalid parameters). */
export class InvalidPathQueryError extends StellarSplitError {
  readonly context: Record<string, unknown> | undefined;

  constructor(message: string, context?: Record<string, unknown>) {
    super(message, "INVALID_PATH_QUERY", context);
    this.name = "InvalidPathQueryError";
    this.context = context;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an invoice cannot be cloned (cloneability pre-flight failed). */
export class InvoiceNotCloneableError extends StellarSplitError {
  readonly report: import("./preflight/InvoiceCloneabilityValidator.js").CloneabilityReport;
  readonly details: import("./preflight/InvoiceCloneabilityValidator.js").CloneabilityReport;

  constructor(report: import("./preflight/InvoiceCloneabilityValidator.js").CloneabilityReport) {
    const fields = report.fieldReports.map((f) => f.field).join(", ");
    super(
      `Invoice ${report.invoiceId} is not cloneable: ${fields}`,
      "INVOICE_NOT_CLONEABLE",
      { fieldReports: report.fieldReports },
    );
    this.name = "InvoiceNotCloneableError";
    this.report = report;
    this.details = report;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when one or more recipients fail a pre-payment balance pre-check. */
export class RecipientPreCheckFailedError extends StellarSplitError {
  readonly failingResults: Array<{
    recipient: string;
    checks: Array<{ name: string; passed: boolean; detail?: string }>;
    passed: boolean;
    remediations: string[];
  }>;

  constructor(
    failingResults: Array<{
      recipient: string;
      checks: Array<{ name: string; passed: boolean; detail?: string }>;
      passed: boolean;
      remediations: string[];
    }>,
  ) {
    const summary = failingResults
      .map((r) => {
        const failingChecks = r.checks
          .filter((c) => !c.passed)
          .map((c) => c.name)
          .join(", ");
        return `${r.recipient}: ${failingChecks || "unknown check"}`;
      })
      .join("; ");
    super(
      `Recipient pre-check failed: ${summary}`,
      "RECIPIENT_PRE_CHECK_FAILED",
      { count: failingResults.length },
    );
    this.name = "RecipientPreCheckFailedError";
    this.failingResults = failingResults;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a caller does not meet the token gate policy's balance requirement. */
export class TokenGateAccessDeniedError extends StellarSplitError {
  readonly callerAccountId: string;
  readonly assetCode: string;
  readonly required: string;
  readonly actual: string;

  constructor(
    callerAccountId: string,
    assetCode: string,
    required: string,
    actual: string,
  ) {
    super(
      `Access denied: ${callerAccountId} holds ${actual} ${assetCode} (minimum required: ${required})`,
      "TOKEN_GATE_ACCESS_DENIED",
      { callerAccountId, assetCode, required, actual },
    );
    this.name = "TokenGateAccessDeniedError";
    this.callerAccountId = callerAccountId;
    this.assetCode = assetCode;
    this.required = required;
    this.actual = actual;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a stellar.toml file cannot be fetched or is unreachable. */
export class StellarTomlFetchError extends StellarSplitError {
  readonly domain: string;

  constructor(domain: string, cause?: string) {
    super(
      cause
        ? `Failed to fetch stellar.toml for domain "${domain}": ${cause}`
        : `Failed to fetch stellar.toml for domain "${domain}"`,
      "STELLAR_TOML_FETCH_ERROR",
      { domain },
    );
    this.name = "StellarTomlFetchError";
    this.domain = domain;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown when a TLS certificate fingerprint for an anchor HTTPS endpoint does
 * not match the configured pinned fingerprint (#780).
 *
 * The fingerprint should be a colon-separated uppercase hex string in the
 * standard `openssl` format, e.g. `"AA:BB:CC:..."`.
 */
export class CertificatePinningError extends StellarSplitError {
  readonly domain: string;
  readonly expectedFingerprint: string;
  readonly actualFingerprint: string;

  constructor(domain: string, expectedFingerprint: string, actualFingerprint: string) {
    super(
      `Certificate fingerprint mismatch for domain "${domain}": ` +
        `expected "${expectedFingerprint}", got "${actualFingerprint}"`,
      "CERTIFICATE_PINNING_ERROR",
      { domain, expectedFingerprint, actualFingerprint },
    );
    this.name = "CertificatePinningError";
    this.domain = domain;
    this.expectedFingerprint = expectedFingerprint;
    this.actualFingerprint = actualFingerprint;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown when a `stellar.toml` file carries a VERSION that is not listed in
 * {@link SUPPORTED_TOML_VERSIONS} (#779).
 */
export class UnsupportedTomlVersionError extends StellarSplitError {
  readonly encounteredVersion: string;

  constructor(encounteredVersion: string) {
    super(
      `Unsupported stellar.toml VERSION "${encounteredVersion}". ` +
        `Supported versions: ${JSON.stringify([2.0, 2.1])}`,
      "UNSUPPORTED_TOML_VERSION",
      { encounteredVersion },
    );
    this.name = "UnsupportedTomlVersionError";
    this.encounteredVersion = encounteredVersion;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when all channel accounts in the pool are busy and the acquire timeout elapses. */
export class ChannelExhaustedError extends StellarSplitError {
  readonly poolSize: number;
  readonly timeoutMs: number;

  constructor(poolSize: number, timeoutMs: number) {
    super(
      `All ${poolSize} channel account${poolSize === 1 ? "" : "s"} are in use and the acquire timeout of ${timeoutMs}ms elapsed`,
      "CHANNEL_EXHAUSTED",
      { poolSize, timeoutMs },
    );
    this.name = "ChannelExhaustedError";
    this.poolSize = poolSize;
    this.timeoutMs = timeoutMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// SdkError / SdkErrorCode (issue #607)
//
// A typed, machine-checkable error code paired with a generic error class,
// so callers can switch on `err.code` instead of string-matching `.message`.
// ---------------------------------------------------------------------------

/**
 * Machine-readable error codes carried by {@link SdkError}.
 *
 * Grouped by failure category and designed to be comprehensive: every
 * distinct SDK failure mode maps to exactly one code. Use
 * {@link describeSdkErrorCode} for a human-readable description of each code
 * and {@link isRetryableErrorCode} to check whether the failure is transient
 * and safe to retry.
 *
 * @see {@link SDK_ERROR_CODE_DESCRIPTIONS} for per-code descriptions.
 * @see docs/ERROR_CODES.md for the full error-code and recovery reference.
 */
export enum SdkErrorCode {
  // --- Invoice / resource lifecycle -----------------------------------
  /** The requested invoice does not exist on-chain. */
  INVOICE_NOT_FOUND = "INVOICE_NOT_FOUND",
  /** The invoice exists but is not in the Pending state required by the operation. */
  INVOICE_NOT_PENDING = "INVOICE_NOT_PENDING",
  /** The invoice's payment deadline has passed. */
  DEADLINE_EXPIRED = "DEADLINE_EXPIRED",
  /** The invoice is frozen (active dispute or lock) and cannot be modified. */
  INVOICE_FROZEN = "INVOICE_FROZEN",
  /** The invoice ID is malformed. */
  INVALID_INVOICE_ID = "INVALID_INVOICE_ID",
  /** The invoice deadline is invalid (not a future timestamp). */
  INVALID_DEADLINE = "INVALID_DEADLINE",
  /** The invoice status value is not recognized. */
  INVALID_STATUS = "INVALID_STATUS",

  // --- Accounts & funds -----------------------------------------------
  /** The referenced Stellar account does not exist on the network. */
  ACCOUNT_NOT_FOUND = "ACCOUNT_NOT_FOUND",
  /** The account balance is too low to cover the operation. */
  INSUFFICIENT_FUNDS = "INSUFFICIENT_FUNDS",

  // --- Input validation ------------------------------------------------
  /** A generic input failed validation (malformed JSON, out-of-range value, ...). */
  INVALID_INPUT = "INVALID_INPUT",
  /** A Stellar account address (`G...`/`M...`) is malformed. */
  INVALID_ADDRESS = "INVALID_ADDRESS",
  /** A Soroban contract address (`C...`) is malformed or fails its checksum. */
  INVALID_CONTRACT_ADDRESS = "INVALID_CONTRACT_ADDRESS",
  /** A payment amount is malformed or out of range. */
  INVALID_AMOUNT = "INVALID_AMOUNT",
  /** One or more recipient addresses are invalid. */
  INVALID_RECIPIENT = "INVALID_RECIPIENT",
  /** The SDK configuration is invalid. */
  INVALID_CONFIG = "INVALID_CONFIG",
  /** A required field is missing from the request. */
  MISSING_REQUIRED_FIELD = "MISSING_REQUIRED_FIELD",
  /** A provided value is outside its permitted range. */
  VALUE_OUT_OF_RANGE = "VALUE_OUT_OF_RANGE",

  // --- Network / transport --------------------------------------------
  /** A generic network failure (DNS, TLS, connection reset, ...). */
  NETWORK_ERROR = "NETWORK_ERROR",
  /** A network request timed out. */
  NETWORK_TIMEOUT = "NETWORK_TIMEOUT",
  /** The RPC node rejected or failed to process the request. */
  RPC_FAILED = "RPC_FAILED",
  /** Horizon returned an error response. */
  HORIZON_ERROR = "HORIZON_ERROR",
  /** The service is temporarily unavailable (overloaded or down). */
  SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE",
  /** The endpoint is rate limiting requests. */
  RATE_LIMITED = "RATE_LIMITED",
  /** The connection to the endpoint was refused. */
  CONNECTION_REFUSED = "CONNECTION_REFUSED",
  /** The endpoint hostname could not be resolved. */
  DNS_RESOLUTION_FAILED = "DNS_RESOLUTION_FAILED",
  /** A TLS/SSL error occurred while contacting the endpoint. */
  TLS_ERROR = "TLS_ERROR",

  // --- Transaction lifecycle ------------------------------------------
  /** The transaction was rejected or failed on-chain. */
  TRANSACTION_FAILED = "TRANSACTION_FAILED",
  /** The transaction's time bounds elapsed before it was included in a ledger. */
  TRANSACTION_EXPIRED = "TRANSACTION_EXPIRED",
  /** The transaction's sequence number does not match the account state. */
  SEQUENCE_MISMATCH = "SEQUENCE_MISMATCH",
  /** The provided fee is below the network minimum or the resource fee quote. */
  INSUFFICIENT_FEE = "INSUFFICIENT_FEE",
  /** Submitting the transaction to the network failed. */
  SUBMISSION_FAILED = "SUBMISSION_FAILED",
  /** The transaction was submitted but was not confirmed in time. */
  CONFIRMATION_TIMEOUT = "CONFIRMATION_TIMEOUT",
  /** Pre-submit transaction verification found one or more failed checks. */
  VERIFICATION_FAILED = "VERIFICATION_FAILED",
  /** A required signature is missing from the transaction. */
  MISSING_SIGNATURE = "MISSING_SIGNATURE",
  /** A signature present on the transaction failed cryptographic verification. */
  INVALID_SIGNATURE = "INVALID_SIGNATURE",
  /** The transaction could not be found by hash. */
  TRANSACTION_NOT_FOUND = "TRANSACTION_NOT_FOUND",
  /** An identical transaction was already submitted. */
  DUPLICATE_TRANSACTION = "DUPLICATE_TRANSACTION",
  /** The transaction envelope is malformed. */
  TRANSACTION_MALFORMED = "TRANSACTION_MALFORMED",

  // --- Soroban contract execution --------------------------------------
  /** The referenced contract does not exist on the network. */
  CONTRACT_NOT_FOUND = "CONTRACT_NOT_FOUND",
  /** The contract rejected the transaction (panic or error result). */
  CONTRACT_REJECTED = "CONTRACT_REJECTED",
  /** Simulating the contract invocation failed. */
  SIMULATION_FAILED = "SIMULATION_FAILED",
  /** The invocation exceeded the Soroban CPU or memory budget. */
  OUT_OF_RESOURCE = "OUT_OF_RESOURCE",
  /** The contract panicked during execution. */
  CONTRACT_PANIC = "CONTRACT_PANIC",
  /** The contract invocation failed. */
  CONTRACT_INVOCATION_FAILED = "CONTRACT_INVOCATION_FAILED",

  // --- Authorization ---------------------------------------------------
  /** The caller is not authorized to perform the operation. */
  UNAUTHORIZED = "UNAUTHORIZED",
  /** No wallet is connected (or the wallet connection was lost). */
  WALLET_NOT_CONNECTED = "WALLET_NOT_CONNECTED",
  /** Wallet / signer authentication failed. */
  AUTHENTICATION_FAILED = "AUTHENTICATION_FAILED",
  /** The action is forbidden for the current account. */
  FORBIDDEN = "FORBIDDEN",
  /** The authentication session has expired. */
  SESSION_EXPIRED = "SESSION_EXPIRED",

  // --- Operational / state ---------------------------------------------
  /** Concurrent modification produced a state conflict (e.g. merge conflict). */
  STATE_CONFLICT = "STATE_CONFLICT",
  /** The circuit breaker is open and calls are being short-circuited. */
  CIRCUIT_OPEN = "CIRCUIT_OPEN",
  /** The operation was aborted before completion. */
  OPERATION_ABORTED = "OPERATION_ABORTED",
  /** A batch exceeds the maximum permitted size. */
  BATCH_TOO_LARGE = "BATCH_TOO_LARGE",
  /** An unexpected internal SDK error. */
  INTERNAL_ERROR = "INTERNAL_ERROR",
  /** The feature is not implemented in the current SDK version. */
  NOT_IMPLEMENTED = "NOT_IMPLEMENTED",
  /** The configured network is not supported. */
  UNSUPPORTED_NETWORK = "UNSUPPORTED_NETWORK",
  /** The SDK is misconfigured. */
  CONFIGURATION_ERROR = "CONFIGURATION_ERROR",
}

/** Generic SDK error carrying a typed {@link SdkErrorCode} and optional details. */
export class SdkError extends Error {
  readonly code: SdkErrorCode;
  readonly details?: unknown;

  constructor(message: string, code: SdkErrorCode, details?: unknown) {
    super(message);
    this.name = "SdkError";
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isSdkError(err: unknown): err is SdkError {
  return err instanceof SdkError;
}

/**
 * Human-readable description for every {@link SdkErrorCode}.
 *
 * Exhaustive by construction: adding a new code to the enum without adding a
 * description here is a compile error.
 */
export const SDK_ERROR_CODE_DESCRIPTIONS: Record<SdkErrorCode, string> = {
  [SdkErrorCode.INVOICE_NOT_FOUND]: "The requested invoice does not exist on-chain.",
  [SdkErrorCode.INVOICE_NOT_PENDING]:
    "The invoice is not in the Pending state required by this operation.",
  [SdkErrorCode.DEADLINE_EXPIRED]: "The invoice's payment deadline has passed.",
  [SdkErrorCode.INVOICE_FROZEN]: "The invoice is frozen due to an active dispute or lock.",
  [SdkErrorCode.ACCOUNT_NOT_FOUND]: "The referenced Stellar account does not exist on the network.",
  [SdkErrorCode.INSUFFICIENT_FUNDS]: "The account balance is too low to cover the operation.",
  [SdkErrorCode.INVALID_INPUT]: "A generic input failed validation.",
  [SdkErrorCode.INVALID_ADDRESS]: "A Stellar account address is malformed.",
  [SdkErrorCode.INVALID_CONTRACT_ADDRESS]:
    "A Soroban contract address is malformed or fails its CRC16 checksum.",
  [SdkErrorCode.INVALID_AMOUNT]: "A payment amount is malformed or out of range.",
  [SdkErrorCode.INVALID_RECIPIENT]: "One or more recipient addresses are invalid.",
  [SdkErrorCode.INVALID_CONFIG]: "The SDK configuration is invalid.",
  [SdkErrorCode.NETWORK_ERROR]: "A network-level failure occurred (DNS, TLS, connection reset).",
  [SdkErrorCode.NETWORK_TIMEOUT]: "A network request timed out.",
  [SdkErrorCode.RPC_FAILED]: "The RPC node rejected or failed to process the request.",
  [SdkErrorCode.HORIZON_ERROR]: "Horizon returned an error response.",
  [SdkErrorCode.SERVICE_UNAVAILABLE]: "The network endpoint is temporarily unavailable.",
  [SdkErrorCode.RATE_LIMITED]: "The endpoint is rate limiting requests.",
  [SdkErrorCode.TRANSACTION_FAILED]: "The transaction was rejected or failed on-chain.",
  [SdkErrorCode.TRANSACTION_EXPIRED]:
    "The transaction's time bounds elapsed before it was included in a ledger.",
  [SdkErrorCode.SEQUENCE_MISMATCH]:
    "The transaction's sequence number does not match the account's current sequence.",
  [SdkErrorCode.INSUFFICIENT_FEE]: "The provided fee is below the required minimum.",
  [SdkErrorCode.SUBMISSION_FAILED]: "Submitting the transaction to the network failed.",
  [SdkErrorCode.CONFIRMATION_TIMEOUT]:
    "The transaction was submitted but was not confirmed in time.",
  [SdkErrorCode.VERIFICATION_FAILED]:
    "Pre-submit transaction verification found one or more failed checks.",
  [SdkErrorCode.MISSING_SIGNATURE]: "A required signature is missing from the transaction.",
  [SdkErrorCode.INVALID_SIGNATURE]:
    "A signature on the transaction failed cryptographic verification.",
  [SdkErrorCode.CONTRACT_NOT_FOUND]: "The referenced contract does not exist on the network.",
  [SdkErrorCode.CONTRACT_REJECTED]:
    "The contract rejected the transaction (panic or error result).",
  [SdkErrorCode.SIMULATION_FAILED]: "Simulating the contract invocation failed.",
  [SdkErrorCode.OUT_OF_RESOURCE]: "The invocation exceeded the Soroban CPU or memory budget.",
  [SdkErrorCode.UNAUTHORIZED]: "The caller is not authorized to perform the operation.",
  [SdkErrorCode.WALLET_NOT_CONNECTED]: "No wallet is connected, or the connection was lost.",
  [SdkErrorCode.AUTHENTICATION_FAILED]: "Wallet or signer authentication failed.",
  [SdkErrorCode.STATE_CONFLICT]: "Concurrent modification produced a state conflict.",
  [SdkErrorCode.CIRCUIT_OPEN]: "The circuit breaker is open and calls are short-circuited.",
  [SdkErrorCode.OPERATION_ABORTED]: "The operation was aborted before completion.",
  [SdkErrorCode.BATCH_TOO_LARGE]: "A batch exceeds the maximum permitted size.",
  [SdkErrorCode.INTERNAL_ERROR]: "An unexpected internal SDK error occurred.",
  [SdkErrorCode.INVALID_INVOICE_ID]: "The invoice ID is malformed.",
  [SdkErrorCode.INVALID_DEADLINE]: "The invoice deadline is invalid (not a future timestamp).",
  [SdkErrorCode.INVALID_STATUS]: "The invoice status value is not recognized.",
  [SdkErrorCode.MISSING_REQUIRED_FIELD]: "A required field is missing from the request.",
  [SdkErrorCode.VALUE_OUT_OF_RANGE]: "A provided value is outside its permitted range.",
  [SdkErrorCode.CONNECTION_REFUSED]: "The connection to the endpoint was refused.",
  [SdkErrorCode.DNS_RESOLUTION_FAILED]: "The endpoint hostname could not be resolved.",
  [SdkErrorCode.TLS_ERROR]: "A TLS/SSL error occurred while contacting the endpoint.",
  [SdkErrorCode.TRANSACTION_NOT_FOUND]: "The transaction could not be found by hash.",
  [SdkErrorCode.DUPLICATE_TRANSACTION]: "An identical transaction was already submitted.",
  [SdkErrorCode.TRANSACTION_MALFORMED]: "The transaction envelope is malformed.",
  [SdkErrorCode.CONTRACT_PANIC]: "The contract panicked during execution.",
  [SdkErrorCode.CONTRACT_INVOCATION_FAILED]: "The contract invocation failed.",
  [SdkErrorCode.FORBIDDEN]: "The action is forbidden for the current account.",
  [SdkErrorCode.SESSION_EXPIRED]: "The authentication session has expired.",
  [SdkErrorCode.NOT_IMPLEMENTED]: "This feature is not implemented in the current SDK version.",
  [SdkErrorCode.UNSUPPORTED_NETWORK]: "The configured network is not supported.",
  [SdkErrorCode.CONFIGURATION_ERROR]: "The SDK is misconfigured.",
};

/**
 * Codes that describe transient failures where retrying the same logical
 * request (unchanged) is safe and may succeed.
 *
 * Deliberately conservative: transaction-state errors such as
 * `SEQUENCE_MISMATCH` or `TRANSACTION_FAILED` are excluded because a blind
 * retry can double-submit; they require rebuilding the transaction instead.
 */
export const RETRYABLE_ERROR_CODES: ReadonlySet<SdkErrorCode> = new Set<SdkErrorCode>([
  SdkErrorCode.NETWORK_TIMEOUT,
  SdkErrorCode.NETWORK_ERROR,
  SdkErrorCode.RPC_FAILED,
  SdkErrorCode.HORIZON_ERROR,
  SdkErrorCode.SERVICE_UNAVAILABLE,
  SdkErrorCode.RATE_LIMITED,
  SdkErrorCode.CONFIRMATION_TIMEOUT,
]);

/**
 * Return a human-readable description for an {@link SdkErrorCode}.
 *
 * Unknown strings fall back to a generic description so callers can safely
 * pass through arbitrary code strings (e.g. from parsed error payloads).
 *
 * @param code - An SdkErrorCode member or any code string (matched
 *   case-insensitively).
 */
export function describeSdkErrorCode(code: SdkErrorCode | string): string {
  return (
    SDK_ERROR_CODE_DESCRIPTIONS[code.toUpperCase() as SdkErrorCode] ??
    "Unknown SDK error code."
  );
}

/**
 * Report whether a code describes a transient failure that is safe to retry
 * unchanged. Unknown codes are treated as not retryable.
 *
 * @param code - An SdkErrorCode member or any code string (matched
 *   case-insensitively).
 */
export function isRetryableErrorCode(code: SdkErrorCode | string): boolean {
  return RETRYABLE_ERROR_CODES.has(code.toUpperCase() as SdkErrorCode);
}

/** Full lookup entry for an {@link SdkErrorCode}: its code, description, and retry eligibility. */
export interface SdkErrorCodeDefinition {
  code: SdkErrorCode;
  description: string;
  retryable: boolean;
}

/**
 * Look up the full {@link SdkErrorCodeDefinition} for a code string, or
 * `undefined` when the string doesn't match a known {@link SdkErrorCode}.
 *
 * @param code - An SdkErrorCode member or any code string (matched
 *   case-insensitively).
 */
export function getErrorByCode(code: SdkErrorCode | string): SdkErrorCodeDefinition | undefined {
  const normalized = code.toUpperCase() as SdkErrorCode;
  if (!(normalized in SDK_ERROR_CODE_DESCRIPTIONS)) return undefined;
  return {
    code: normalized,
    description: SDK_ERROR_CODE_DESCRIPTIONS[normalized],
    retryable: RETRYABLE_ERROR_CODES.has(normalized),
  };
}

// ---------------------------------------------------------------------------
// Contract address validation error (issue #1065)
// ---------------------------------------------------------------------------

/**
 * Thrown when a string is not a well-formed Soroban contract address
 * (`C...`, 56 base32 characters, valid CRC16 checksum).
 */
export class InvalidContractAddressError extends StellarSplitError {
  /** The rejected address value. */
  readonly address: string;
  /** Human-readable reason(s) the address was rejected. */
  readonly reasons: string[];

  constructor(address: string, reasons: string[]) {
    super(
      `Invalid contract address: ${reasons.join("; ")}`,
      "INVALID_CONTRACT_ADDRESS",
      { address, reasons },
    );
    this.name = "InvalidContractAddressError";
    this.address = address;
    this.reasons = reasons;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isInvalidContractAddressError(err: unknown): err is InvalidContractAddressError {
  return err instanceof InvalidContractAddressError;
}

// ---------------------------------------------------------------------------
// Transaction verification error (issue #1066)
// ---------------------------------------------------------------------------

/** Thrown by transaction verification when one or more checks fail. */
export class TransactionVerificationError extends StellarSplitError {
  /** Names of the verification checks that failed. */
  readonly failedChecks: string[];

  constructor(failedChecks: string[], context?: Record<string, unknown>) {
    super(
      `Transaction verification failed: ${failedChecks.join(", ")}`,
      "VERIFICATION_FAILED",
      { failedChecks, ...context },
    );
    this.name = "TransactionVerificationError";
    this.failedChecks = failedChecks;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isTransactionVerificationError(err: unknown): err is TransactionVerificationError {
  return err instanceof TransactionVerificationError;
}

// ---------------------------------------------------------------------------
// Three-way merge errors (issue #703)
// ---------------------------------------------------------------------------

/**
 * Thrown by {@link mergeInvoices} when both local and remote branches have
 * modified the same field relative to the common base, producing a conflict
 * that cannot be resolved automatically.
 */
export class MergeConflictError extends StellarSplitError {
  /** The invoice field that caused the conflict. */
  readonly field: string;
  /** The value of the field on the base (common ancestor) invoice. */
  readonly baseValue: unknown;
  /** The value of the field on the local branch. */
  readonly localValue: unknown;
  /** The value of the field on the remote branch. */
  readonly remoteValue: unknown;

  constructor(
    field: string,
    baseValue: unknown,
    localValue: unknown,
    remoteValue: unknown,
  ) {
    super(
      `Merge conflict on field "${field}": both branches diverged from base`,
      "MERGE_CONFLICT",
      {
        field,
        baseValue: typeof baseValue === "bigint" ? baseValue.toString() : baseValue,
        localValue: typeof localValue === "bigint" ? localValue.toString() : localValue,
        remoteValue: typeof remoteValue === "bigint" ? remoteValue.toString() : remoteValue,
      },
    );
    this.name = "MergeConflictError";
    this.field = field;
    this.baseValue = baseValue;
    this.localValue = localValue;
    this.remoteValue = remoteValue;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isMergeConflictError(err: unknown): err is MergeConflictError {
  return err instanceof MergeConflictError;
}

// ---------------------------------------------------------------------------
// Keypair format and signing validation errors (issue #768)
// ---------------------------------------------------------------------------

/**
 * Thrown when a KeypairSigner is constructed with an invalid secret key or keypair.
 */
export class InvalidKeypairError extends StellarSplitError {
  constructor(message: string, context?: Record<string, unknown>, raw?: string) {
    super(message, "INVALID_KEYPAIR", context, raw);
    this.name = "InvalidKeypairError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isInvalidKeypairError(err: unknown): err is InvalidKeypairError {
  return err instanceof InvalidKeypairError;
}

/** Thrown when a wallet deep-link or extension connection times out. */
export class WalletConnectionTimeoutError extends StellarSplitError {
  readonly timeoutMs: number;

  constructor(message: string, opts: { timeoutMs: number }) {
    super(
      message,
      "WALLET_CONNECTION_TIMEOUT",
      opts,
    );
    this.name = "WalletConnectionTimeoutError";
    this.timeoutMs = opts.timeoutMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isWalletConnectionTimeoutError(err: unknown): err is WalletConnectionTimeoutError {
  return err instanceof WalletConnectionTimeoutError;
}

// ---------------------------------------------------------------------------
// Batch operations errors
// ---------------------------------------------------------------------------

/** Thrown when a batch operation exceeds the maximum allowed size. */
export class BatchTooLargeError extends StellarSplitError {
  readonly batchSize: number;
  readonly maxSize: number;

  constructor(batchSize: number, maxSize: number = 20) {
    super(
      `Batch size ${batchSize} exceeds maximum of ${maxSize}`,
      "BATCH_TOO_LARGE",
      { batchSize, maxSize },
    );
    this.name = "BatchTooLargeError";
    this.batchSize = batchSize;
    this.maxSize = maxSize;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isBatchTooLargeError(err: unknown): err is BatchTooLargeError {
  return err instanceof BatchTooLargeError;
}

// ---------------------------------------------------------------------------
// Rounds, Milestones, and Referrals Errors (issues #878, #879, #880, #881)
// ---------------------------------------------------------------------------

/** Thrown when closeRound is called before the round timestamp has ended. */
export class RoundNotEndedError extends StellarSplitError {
  readonly invoiceId: string;
  readonly roundEnd: number;

  constructor(invoiceId: string, roundEnd: number, raw?: string) {
    super(
      `Round has not ended yet for invoice ${invoiceId} (ends at ${roundEnd})`,
      "ROUND_NOT_ENDED",
      { invoiceId, roundEnd },
      raw
    );
    this.name = "RoundNotEndedError";
    this.invoiceId = invoiceId;
    this.roundEnd = roundEnd;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isRoundNotEndedError(err: unknown): err is RoundNotEndedError {
  return err instanceof RoundNotEndedError;
}

/** Thrown when completeMilestone is called for an index that is not active. */
export class WrongMilestoneError extends StellarSplitError {
  readonly invoiceId: string;
  readonly requestedIndex: number;
  readonly activeIndex: number;

  constructor(invoiceId: string, requestedIndex: number, activeIndex: number, raw?: string) {
    super(
      `Milestone ${requestedIndex} is not active for invoice ${invoiceId} (active: ${activeIndex})`,
      "WRONG_MILESTONE",
      { invoiceId, requestedIndex, activeIndex },
      raw
    );
    this.name = "WrongMilestoneError";
    this.invoiceId = invoiceId;
    this.requestedIndex = requestedIndex;
    this.activeIndex = activeIndex;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isWrongMilestoneError(err: unknown): err is WrongMilestoneError {
  return err instanceof WrongMilestoneError;
}

/** Thrown when claimReferralRewards is called with a zero balance. */
export class NothingToClaimError extends StellarSplitError {
  readonly address: string;

  constructor(address: string, raw?: string) {
    super(
      `No referral rewards to claim for address ${address}`,
      "NOTHING_TO_CLAIM",
      { address },
      raw
    );
    this.name = "NothingToClaimError";
    this.address = address;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isNothingToClaimError(err: unknown): err is NothingToClaimError {
  return err instanceof NothingToClaimError;
}

/** Thrown when an invoice is expired (round_end / deadline already passed). */
export class InvoiceExpiredError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(`Invoice ${invoiceId} has expired`, "INVOICE_EXPIRED", { invoiceId }, raw);
    this.name = "InvoiceExpiredError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isInvoiceExpiredError(err: unknown): err is InvoiceExpiredError {
  return err instanceof InvoiceExpiredError;
}

/** Thrown when payer is not on the whitelist for a restricted invoice. */
export class PayerNotWhitelistedError extends StellarSplitError {
  readonly invoiceId: string;
  readonly payer: string;

  constructor(invoiceId: string, payer: string, raw?: string) {
    super(
      `Payer ${payer} is not whitelisted for invoice ${invoiceId}`,
      "PAYER_NOT_WHITELISTED",
      { invoiceId, payer },
      raw
    );
    this.name = "PayerNotWhitelistedError";
    this.invoiceId = invoiceId;
    this.payer = payer;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPayerNotWhitelistedError(err: unknown): err is PayerNotWhitelistedError {
  return err instanceof PayerNotWhitelistedError;
}

/** Thrown when a payer's contribution exceeds their per-payer cap. */
export class ContributionCapExceededError extends StellarSplitError {
  readonly invoiceId: string;
  readonly payer: string;
  readonly cap: bigint;
  readonly attempted: bigint;

  constructor(invoiceId: string, payer: string, cap: bigint, attempted: bigint, raw?: string) {
    super(
      `Contribution cap exceeded for payer ${payer} on invoice ${invoiceId}: cap ${cap}, attempted ${attempted}`,
      "CONTRIBUTION_CAP_EXCEEDED",
      { invoiceId, payer, cap: cap.toString(), attempted: attempted.toString() },
      raw
    );
    this.name = "ContributionCapExceededError";
    this.invoiceId = invoiceId;
    this.payer = payer;
    this.cap = cap;
    this.attempted = attempted;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isContributionCapExceededError(err: unknown): err is ContributionCapExceededError {
  return err instanceof ContributionCapExceededError;
}

/**
 * Thrown when a payment is attempted during an active cooldown window.
 * Includes retryAfter so callers know when they may try again.
 */
export class PaymentCooldownActiveError extends StellarSplitError {
  readonly invoiceId: string;
  readonly payer: string;
  /** The earliest time after which the payer may retry. */
  readonly retryAfter: Date;

  constructor(invoiceId: string, payer: string, retryAfterTimestamp: number, raw?: string) {
    const retryAfter = new Date(retryAfterTimestamp * 1000);
    super(
      `Payment cooldown active for payer ${payer} on invoice ${invoiceId}. Retry after ${retryAfter.toISOString()}`,
      "PAYMENT_COOLDOWN_ACTIVE",
      { invoiceId, payer, retryAfterTimestamp },
      raw
    );
    this.name = "PaymentCooldownActiveError";
    this.invoiceId = invoiceId;
    this.payer = payer;
    this.retryAfter = retryAfter;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPaymentCooldownActiveError(err: unknown): err is PaymentCooldownActiveError {
  return err instanceof PaymentCooldownActiveError;
}

/** Thrown when the contract is administratively frozen for all operations. */
export class ContractFrozenError extends StellarSplitError {
  constructor(raw?: string) {
    super("Contract is frozen and not accepting operations", "CONTRACT_FROZEN", undefined, raw);
    this.name = "ContractFrozenError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isContractFrozenError(err: unknown): err is ContractFrozenError {
  return err instanceof ContractFrozenError;
}

/** Thrown when an invoice has been fully funded and cannot receive more payments. */
export class InvoiceFullyFundedError extends StellarSplitError {
  readonly invoiceId: string;

  constructor(invoiceId: string, raw?: string) {
    super(`Invoice ${invoiceId} is already fully funded`, "INVOICE_FULLY_FUNDED", { invoiceId }, raw);
    this.name = "InvoiceFullyFundedError";
    this.invoiceId = invoiceId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isInvoiceFullyFundedError(err: unknown): err is InvoiceFullyFundedError {
  return err instanceof InvoiceFullyFundedError;
}

/** Thrown when delegate limit is reached. */
export class DelegateLimitReachedError extends StellarSplitError {
  readonly invoiceId: string;
  readonly limit: number;

  constructor(invoiceId: string, limit: number = 3) {
    super(
      `Invoice ${invoiceId} has reached the delegate limit of ${limit}`,
      "DELEGATE_LIMIT_REACHED",
      { invoiceId, limit },
    );
    this.name = "DelegateLimitReachedError";
    this.invoiceId = invoiceId;
    this.limit = limit;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isDelegateLimitReachedError(err: unknown): err is DelegateLimitReachedError {
  return err instanceof DelegateLimitReachedError;
}

/** Thrown when deadline validation fails. */
export class DeadlineValidationError extends ValidationError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, context, "DEADLINE_VALIDATION_ERROR");
    this.name = "DeadlineValidationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isDeadlineValidationError(err: unknown): err is DeadlineValidationError {
  return err instanceof DeadlineValidationError;
}

/** Thrown when amount validation fails. */
export class AmountValidationError extends ValidationError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, context, "AMOUNT_VALIDATION_ERROR");
    this.name = "AmountValidationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isAmountValidationError(err: unknown): err is AmountValidationError {
  return err instanceof AmountValidationError;
}

/** Thrown when address validation fails. */
export class AddressValidationError extends ValidationError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, context, "ADDRESS_VALIDATION_ERROR");
    this.name = "AddressValidationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isAddressValidationError(err: unknown): err is AddressValidationError {
  return err instanceof AddressValidationError;
}

/** Thrown when signature validation fails. */
export class SignatureValidationError extends ValidationError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, context, "SIGNATURE_VALIDATION_ERROR");
    this.name = "SignatureValidationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isSignatureValidationError(err: unknown): err is SignatureValidationError {
  return err instanceof SignatureValidationError;
}

// ---------------------------------------------------------------------------
// Input sanitization errors (issue #1251)
// ---------------------------------------------------------------------------

/**
 * Thrown when an input fails sanitization and cannot be safely coerced into
 * an acceptable value (e.g. it contains a disallowed pattern or is not on the
 * configured whitelist).
 */
export class SanitizationError extends StellarSplitError {
  /** The name of the input that failed sanitization. */
  readonly field: string;
  /** The sanitization rule that rejected the input. */
  readonly rule: string;
  /** Human-readable reason(s) the input was rejected. */
  readonly reasons: string[];

  constructor(field: string, rule: string, reasons: string[], context?: Record<string, unknown>) {
    super(
      `Input sanitization failed for "${field}" (rule: ${rule}): ${reasons.join("; ")}`,
      "SANITIZATION_ERROR",
      { field, rule, reasons, ...context },
    );
    this.name = "SanitizationError";
    this.field = field;
    this.rule = rule;
    this.reasons = reasons;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isSanitizationError(err: unknown): err is SanitizationError {
  return err instanceof SanitizationError;
}

/** Thrown when an input value is not present in the configured whitelist. */
export class WhitelistViolationError extends SanitizationError {
  /** The rejected value (stringified for safe logging). */
  readonly value: string;

  constructor(field: string, value: unknown, context?: Record<string, unknown>) {
    const stringified = typeof value === "string" ? value : String(value);
    super(field, "whitelist", [`value "${stringified}" is not whitelisted`], context);
    this.name = "WhitelistViolationError";
    this.value = stringified;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isWhitelistViolationError(err: unknown): err is WhitelistViolationError {
  return err instanceof WhitelistViolationError;
}

// ---------------------------------------------------------------------------
// Rate limiting errors (issue #1252)
// ---------------------------------------------------------------------------

/**
 * Thrown when a request exceeds its configured rate limit.
 *
 * Carries the limit metadata so callers can back off intelligently and
 * surface `retryAfterMs` to end users.
 */
export class RateLimitExceededError extends StellarSplitError {
  /** The rate-limit key (e.g. method name or user identifier) that was exceeded. */
  readonly key: string;
  /** The configured maximum number of requests in the window. */
  readonly limit: number;
  /** The length of the rate-limit window in milliseconds. */
  readonly windowMs: number;
  /** Milliseconds until the caller may retry. */
  readonly retryAfterMs: number;

  constructor(key: string, limit: number, windowMs: number, retryAfterMs: number) {
    super(
      `Rate limit exceeded for "${key}": ${limit} requests per ${windowMs}ms (retry after ${retryAfterMs}ms)`,
      "RATE_LIMIT_EXCEEDED",
      { key, limit, windowMs, retryAfterMs },
    );
    this.name = "RateLimitExceededError";
    this.key = key;
    this.limit = limit;
    this.windowMs = windowMs;
    this.retryAfterMs = retryAfterMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isRateLimitExceededError(err: unknown): err is RateLimitExceededError {
  return err instanceof RateLimitExceededError;
}

// ---------------------------------------------------------------------------
// CSRF protection errors (issue #1253)
// ---------------------------------------------------------------------------

/** Thrown when a CSRF token is missing, malformed, expired or does not match. */
export class CsrfValidationError extends StellarSplitError {
  /** The reason the token failed validation. */
  readonly reason: string;

  constructor(reason: string, context?: Record<string, unknown>) {
    super(`CSRF validation failed: ${reason}`, "CSRF_VALIDATION_FAILED", { reason, ...context });
    this.name = "CsrfValidationError";
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isCsrfValidationError(err: unknown): err is CsrfValidationError {
  return err instanceof CsrfValidationError;
}

// ---------------------------------------------------------------------------
// Secure key storage errors (issue #1254)
// ---------------------------------------------------------------------------

/** Thrown when access to a stored key is denied by the access-control policy. */
export class KeyAccessDeniedError extends StellarSplitError {
  /** Identifier of the key whose access was denied. */
  readonly keyId: string;
  /** The principal that attempted the access, if known. */
  readonly principal?: string;
  /** The operation that was attempted (e.g. "read", "rotate"). */
  readonly operation: string;

  constructor(keyId: string, operation: string, principal?: string, context?: Record<string, unknown>) {
    super(
      `Access denied for key "${keyId}" (operation: ${operation})${principal ? ` for principal "${principal}"` : ""}`,
      "KEY_ACCESS_DENIED",
      { keyId, operation, principal, ...context },
    );
    this.name = "KeyAccessDeniedError";
    this.keyId = keyId;
    this.operation = operation;
    this.principal = principal;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isKeyAccessDeniedError(err: unknown): err is KeyAccessDeniedError {
  return err instanceof KeyAccessDeniedError;
}

/** Thrown when encryption or decryption of a stored key fails. */
export class KeyEncryptionError extends StellarSplitError {
  /** Identifier of the key whose encryption operation failed. */
  readonly keyId: string;

  constructor(keyId: string, message: string, context?: Record<string, unknown>) {
    super(
      `Key encryption operation failed for "${keyId}": ${message}`,
      "KEY_ENCRYPTION_ERROR",
      { keyId, ...context },
    );
    this.name = "KeyEncryptionError";
    this.keyId = keyId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isKeyEncryptionError(err: unknown): err is KeyEncryptionError {
  return err instanceof KeyEncryptionError;
}

// ---------------------------------------------------------------------------
// Invoice collaboration (issue #1053)
// ---------------------------------------------------------------------------

/** Thrown when a referenced invoice comment does not exist. */
export class CommentNotFoundError extends StellarSplitError {
  readonly commentId: string;

  constructor(commentId: string) {
    super(`Comment not found: ${commentId}`, "COMMENT_NOT_FOUND", { commentId });
    this.name = "CommentNotFoundError";
    this.commentId = commentId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isCommentNotFoundError(err: unknown): err is CommentNotFoundError {
  return err instanceof CommentNotFoundError;
}

/** Thrown when a referenced multi-approver approval request does not exist. */
export class ApprovalRequestNotFoundError extends StellarSplitError {
  readonly requestId: string;

  constructor(requestId: string) {
    super(`Approval request not found: ${requestId}`, "APPROVAL_REQUEST_NOT_FOUND", { requestId });
    this.name = "ApprovalRequestNotFoundError";
    this.requestId = requestId;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isApprovalRequestNotFoundError(err: unknown): err is ApprovalRequestNotFoundError {
  return err instanceof ApprovalRequestNotFoundError;
}

/** Thrown when an actor attempts a collaboration action their role doesn't permit. */
export class UnauthorizedCollaborationError extends StellarSplitError {
  readonly actor: string;
  readonly action: string;

  constructor(actor: string, action: string, reason: string) {
    super(
      `${actor} is not authorized to ${action}: ${reason}`,
      "UNAUTHORIZED_COLLABORATION",
      { actor, action, reason },
    );
    this.name = "UnauthorizedCollaborationError";
    this.actor = actor;
    this.action = action;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isUnauthorizedCollaborationError(err: unknown): err is UnauthorizedCollaborationError {
  return err instanceof UnauthorizedCollaborationError;
}

// ---------------------------------------------------------------------------
// Fiat price oracle
// ---------------------------------------------------------------------------

/** Thrown when a price oracle's upstream request fails. */
export class PriceOracleFetchError extends StellarSplitError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, "PRICE_ORACLE_FETCH_FAILED", context);
    this.name = "PriceOracleFetchError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPriceOracleFetchError(err: unknown): err is PriceOracleFetchError {
  return err instanceof PriceOracleFetchError;
}

/** Thrown when an upstream API rate limits a price oracle request. */
export class RateLimitError extends StellarSplitError {
  readonly retryAfterSeconds?: number;

  constructor(message: string, retryAfterSeconds?: number) {
    super(message, "RATE_LIMITED", { retryAfterSeconds });
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isRateLimitError(err: unknown): err is RateLimitError {
  return err instanceof RateLimitError;
}

/** Thrown when a currency/amount conversion would lose precision or is invalid. */
export class PrecisionError extends StellarSplitError {
  readonly from: string;
  readonly to: string;

  constructor(from: string, to: string, reason: string) {
    super(`Precision error converting "${from}" to "${to}": ${reason}`, "PRECISION_ERROR", {
      from,
      to,
      reason,
    });
    this.name = "PrecisionError";
    this.from = from;
    this.to = to;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isPrecisionError(err: unknown): err is PrecisionError {
  return err instanceof PrecisionError;
}

// ---------------------------------------------------------------------------
// Contract ABI caching
// ---------------------------------------------------------------------------

/** Thrown when fetching a contract's ABI from the network fails. */
export class AbiFetchError extends StellarSplitError {
  constructor(contractId: string, cause: string) {
    super(`Failed to fetch ABI for contract ${contractId}: ${cause}`, "ABI_FETCH_FAILED", {
      contractId,
      cause,
    });
    this.name = "AbiFetchError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a contract's ABI is not registered with the fetcher and not cached. */
export class AbiNotFoundError extends StellarSplitError {
  constructor(contractId: string) {
    super(`No ABI found for contract ${contractId}`, "ABI_NOT_FOUND", { contractId });
    this.name = "AbiNotFoundError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Invoice version tracking / rollback
// ---------------------------------------------------------------------------

/** Thrown when a requested invoice version does not exist. */
export class InvoiceVersionNotFoundError extends StellarSplitError {
  constructor(invoiceId: string, version: number) {
    super(`Invoice ${invoiceId} has no version ${version}`, "INVOICE_VERSION_NOT_FOUND", {
      invoiceId,
      version,
    });
    this.name = "InvoiceVersionNotFoundError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when rolling back to a version would violate a safety check. */
export class UnsafeRollbackError extends StellarSplitError {
  constructor(invoiceId: string, version: number, reason: string) {
    super(
      `Rollback of invoice ${invoiceId} to version ${version} rejected: ${reason}`,
      "UNSAFE_ROLLBACK",
      { invoiceId, version, reason },
    );
    this.name = "UnsafeRollbackError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a version number is malformed or out of range. */
export class InvalidVersionError extends StellarSplitError {
  constructor(reason: string, version: number) {
    super(`Invalid version ${version}: ${reason}`, "INVALID_VERSION", { reason, version });
    this.name = "InvalidVersionError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Drips Wave issues #870-#873
// ---------------------------------------------------------------------------

/** Thrown when `releasePartial` is called with a basis-point value outside `[1, 10000]`. */
export class InvalidBpsError extends StellarSplitError {
  readonly bps: number;

  constructor(bps: number) {
    super(`Invalid basis points: ${bps}. Must be between 1 and 10000`, "INVALID_BPS", { bps });
    this.name = "InvalidBpsError";
    this.bps = bps;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a `releasePartial` call would push an invoice's cumulative released bps past 10000. */
export class OverReleaseError extends StellarSplitError {
  readonly invoiceId: string;
  readonly currentTotalBps: number;
  readonly requestedBps: number;

  constructor(invoiceId: string, currentTotalBps: number, requestedBps: number) {
    super(
      `Invoice ${invoiceId}: releasing ${requestedBps} more bps would exceed 10000 total (currently ${currentTotalBps})`,
      "OVER_RELEASE",
      { invoiceId, currentTotalBps, requestedBps },
    );
    this.name = "OverReleaseError";
    this.invoiceId = invoiceId;
    this.currentTotalBps = currentTotalBps;
    this.requestedBps = requestedBps;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when `cancelInvoice` is called on an invoice that has already received payment. */
export class CannotCancelFundedInvoiceError extends StellarSplitError {
  readonly invoiceId: string;
  readonly paidAmount: bigint;

  constructor(invoiceId: string, paidAmount: bigint) {
    super(
      `Invoice ${invoiceId} cannot be cancelled: it has already received ${paidAmount.toString()} stroops`,
      "CANNOT_CANCEL_FUNDED_INVOICE",
      { invoiceId, paidAmount },
    );
    this.name = "CannotCancelFundedInvoiceError";
    this.invoiceId = invoiceId;
    this.paidAmount = paidAmount;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when an operation that requires an active invoice is attempted on a terminal one. */
export class InvoiceTerminatedError extends StellarSplitError {
  readonly invoiceId: string;
  readonly status: string;

  constructor(invoiceId: string, status: string) {
    super(`Invoice ${invoiceId} is already ${status} and cannot be modified`, "INVOICE_TERMINATED", {
      invoiceId,
      status,
    });
    this.name = "InvoiceTerminatedError";
    this.invoiceId = invoiceId;
    this.status = status;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Drips Wave issues #874-#877
// ---------------------------------------------------------------------------

/** Thrown when `addToWhitelist` is called but the invoice's whitelist is already at capacity. */
export class WhitelistFullError extends StellarSplitError {
  readonly invoiceId: string;
  readonly limit: number;

  constructor(invoiceId: string, limit: number) {
    super(
      `Whitelist for invoice ${invoiceId} is full (limit: ${limit})`,
      "WHITELIST_FULL",
      { invoiceId, limit },
    );
    this.name = "WhitelistFullError";
    this.invoiceId = invoiceId;
    this.limit = limit;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when a note's content exceeds the maximum allowed byte length. */
export class ContentTooLongError extends StellarSplitError {
  readonly bytesUsed: number;
  readonly bytesAllowed: number;

  constructor(bytesUsed: number, bytesAllowed: number) {
    super(
      `Content is ${bytesUsed} bytes, which exceeds the maximum of ${bytesAllowed} bytes`,
      "CONTENT_TOO_LONG",
      { bytesUsed, bytesAllowed },
    );
    this.name = "ContentTooLongError";
    this.bytesUsed = bytesUsed;
    this.bytesAllowed = bytesAllowed;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Error retryability taxonomy (#881)
// ---------------------------------------------------------------------------

/**
 * Returns whether `err` represents a transient condition worth retrying
 * (network/RPC hiccups, unconfirmed transactions, an open circuit breaker,
 * or an active payment cooldown) as opposed to a permanent/business-logic
 * failure (not found, frozen, unauthorized, validation, etc).
 */
export function isRetryable(err: unknown): boolean {
  return (
    err instanceof RpcError ||
    err instanceof TransactionNotConfirmedError ||
    err instanceof CircuitOpenError ||
    err instanceof PaymentCooldownActiveError
  );
}

