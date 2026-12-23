/**
 * Standalone token swap module (issue #1506).
 *
 * Provides price discovery, slippage handling and execution of a token swap
 * on the Stellar DEX using Horizon strict-send path payments.  All amounts
 * are integer stroops (bigint) so route comparison never loses precision.
 */

import { Asset, Horizon, Operation, TransactionBuilder, BASE_FEE } from "@stellar/stellar-sdk";
import { PathRouter, type PathResult } from "./pathRouter.js";
import { calculateMinimumOutput } from "./ammCalculator.js";
import { PathNotFoundError, StellarSplitError } from "./errors.js";

/** A single swap quote produced by price discovery. */
export interface TokenSwapQuote {
  /** Asset being sold. */
  sourceAsset: Asset;
  /** Asset being bought. */
  destinationAsset: Asset;
  /** Amount of source asset sold, in stroops. */
  sourceAmount: bigint;
  /** Expected amount of destination asset received, in stroops. */
  destinationAmount: bigint;
  /** Minimum acceptable destination amount after slippage, in stroops. */
  minDestinationAmount: bigint;
  /** Slippage tolerance in basis points (1 bps = 0.01 %). */
  slippageBps: number;
  /** Intermediate assets forming the conversion route. */
  path: PathResult["path"];
  /** Effective price: destinationAmount / sourceAmount. */
  price: number;
}

/** Options for {@link TokenSwapper}. */
export interface TokenSwapperConfig {
  /** Horizon server URL used for path discovery and submission. */
  horizonUrl: string;
  /** Network passphrase used when building transactions. */
  networkPassphrase: string;
  /** Default slippage tolerance in basis points. Default: 50 (0.5 %). */
  defaultSlippageBps?: number;
}

/** Parameters for a swap execution. */
export interface ExecuteSwapParams {
  /** Secret key of the account sending the swap. */
  sourceSecret: string;
  /** Asset being sold. */
  sourceAsset: Asset;
  /** Asset being bought. */
  destinationAsset: Asset;
  /** Amount of source asset to sell, in stroops. */
  sourceAmount: bigint;
  /** Account that receives the swapped asset. Defaults to the source account. */
  destination?: string;
  /** Slippage tolerance in basis points. Defaults to the configured default. */
  slippageBps?: number;
}

/** Result of an executed swap. */
export interface TokenSwapResult {
  /** Transaction hash of the submitted swap. */
  hash: string;
  /** The quote that was executed. */
  quote: TokenSwapQuote;
}

/** Thrown when the executed swap would fall below the slippage bound. */
export class SlippageExceededError extends StellarSplitError {
  readonly expected: bigint;
  readonly minimum: bigint;

  constructor(expected: bigint, minimum: bigint) {
    super(
      `Swap output ${expected} is below minimum ${minimum}`,
      "SLIPPAGE_EXCEEDED",
      { expected: expected.toString(), minimum: minimum.toString() },
    );
    this.name = "SlippageExceededError";
    this.expected = expected;
    this.minimum = minimum;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Discovers the best swap price for `sourceAmount` of `sourceAsset` into
 * `destinationAsset` and applies the slippage tolerance to derive the minimum
 * acceptable output.
 */
export async function discoverSwapPrice(
  router: PathRouter,
  sourceAsset: Asset,
  destinationAsset: Asset,
  sourceAmount: bigint,
  slippageBps: number,
): Promise<TokenSwapQuote> {
  if (sourceAmount <= 0n) {
    throw new RangeError("sourceAmount must be greater than zero");
  }
  if (sourceAsset.equals(destinationAsset)) {
    throw new RangeError("sourceAsset and destinationAsset must differ");
  }

  const route = await router.findStrictSendPath({
    sourceAsset,
    sourceAmount,
    destinationAsset,
  });

  const destinationAmount = route.destinationAmount;
  const minDestinationAmount = BigInt(
    calculateMinimumOutput(destinationAmount.toString(), slippageBps),
  );

  const price = Number(destinationAmount) / Number(sourceAmount);

  return {
    sourceAsset,
    destinationAsset,
    sourceAmount,
    destinationAmount,
    minDestinationAmount,
    slippageBps,
    path: route.path,
    price,
  };
}

/**
 * Standalone token swapper: price discovery, slippage handling and execution
 * over Horizon strict-send path payments.
 */
export class TokenSwapper {
  private readonly router: PathRouter;
  private readonly server: Horizon.Server;
  private readonly networkPassphrase: string;
  private readonly defaultSlippageBps: number;

  constructor(config: TokenSwapperConfig) {
    this.router = new PathRouter(config.horizonUrl);
    this.server = new Horizon.Server(config.horizonUrl);
    this.networkPassphrase = config.networkPassphrase;
    this.defaultSlippageBps = config.defaultSlippageBps ?? 50;
  }

  /** Quote a swap without submitting a transaction. */
  async quote(
    sourceAsset: Asset,
    destinationAsset: Asset,
    sourceAmount: bigint,
    slippageBps: number = this.defaultSlippageBps,
  ): Promise<TokenSwapQuote> {
    return discoverSwapPrice(
      this.router,
      sourceAsset,
      destinationAsset,
      sourceAmount,
      slippageBps,
    );
  }

  /**
   * Execute a swap: discover the price, build a strict-send path payment with
   * the slippage-protected minimum, sign and submit it.
   */
  async execute(params: ExecuteSwapParams): Promise<TokenSwapResult> {
    const slippageBps = params.slippageBps ?? this.defaultSlippageBps;
    const quote = await this.quote(
      params.sourceAsset,
      params.destinationAsset,
      params.sourceAmount,
      slippageBps,
    );

    if (quote.destinationAmount < quote.minDestinationAmount) {
      throw new SlippageExceededError(
        quote.destinationAmount,
        quote.minDestinationAmount,
      );
    }

    const { Keypair } = await import("@stellar/stellar-sdk");
    const keypair = Keypair.fromSecret(params.sourceSecret);
    const account = await this.server.loadAccount(keypair.publicKey());

    const pathAssets = quote.path.map((hop) =>
      hop.asset_type === "native"
        ? Asset.native()
        : new Asset(hop.asset_code, hop.asset_issuer),
    );

    const operation = Operation.pathPaymentStrictSend({
      sendAsset: params.sourceAsset,
      sendAmount: quote.sourceAmount.toString(),
      destination: params.destination ?? keypair.publicKey(),
      destAsset: params.destinationAsset,
      destMin: quote.minDestinationAmount.toString(),
      path: pathAssets,
    });

    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(30)
      .build();

    transaction.sign(keypair);

    const response = await this.server.submitTransaction(transaction);
    return { hash: response.hash, quote };
  }
}

export { PathNotFoundError };
