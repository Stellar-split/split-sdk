/**
 * Liquidity Pool Integration for StellarSplit SDK.
 *
 * Provides utilities to query Stellar AMM liquidity pool state,
 * calculate swap estimates, and manage pool participation.
 */

export interface LiquidityPoolAsset {
  code: string;
  issuer?: string;
  amount: bigint;
}

export interface LiquidityPool {
  id: string;
  fee: number; // basis points, e.g. 30 = 0.3%
  assetA: LiquidityPoolAsset;
  assetB: LiquidityPoolAsset;
  totalShares: bigint;
  lastUpdatedLedger: number;
}

export interface SwapEstimate {
  poolId: string;
  inputAsset: string;
  outputAsset: string;
  inputAmount: bigint;
  outputAmount: bigint;
  priceImpactBps: number;
  fee: bigint;
}

export interface PoolDepositResult {
  poolId: string;
  sharesIssued: bigint;
  depositedA: bigint;
  depositedB: bigint;
}

export interface PoolWithdrawResult {
  poolId: string;
  sharesRedeemed: bigint;
  receivedA: bigint;
  receivedB: bigint;
}

export interface LpToken {
  poolId: string;
  code: string;
  totalSupply: bigint;
  holders: Map<string, bigint>;
}

export interface PoolRewardPosition {
  poolId: string;
  account: string;
  shares: bigint;
  /** Timestamp (ms) up to which rewards have been settled. */
  rewardDebt: number;
  claimable: number;
}

export interface PoolRewardConfig {
  /** Reward units emitted per LP share per millisecond. */
  rewardRatePerSharePerMs: number;
  /** Clock override for deterministic tests. Defaults to `Date.now`. */
  now?: () => number;
}

export interface LiquidityPoolClientOptions {
  /** Minimum liquidity (in stroops) required to consider a pool valid */
  minLiquidityThreshold?: bigint;
  /** Maximum price impact in basis points before the client warns */
  maxPriceImpactBps?: number;
}

/** Constant-product AMM invariant: k = reserveA * reserveB */
function invariant(reserveA: bigint, reserveB: bigint): bigint {
  return reserveA * reserveB;
}

/**
 * Calculate the output amount for a constant-product AMM swap.
 * Formula: outputAmount = (reserveOut * inputAmount * (10000 - feeBps)) /
 *                         (reserveIn * 10000 + inputAmount * (10000 - feeBps))
 */
export function calculateSwapOutput(
  inputAmount: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
  feeBps: number
): bigint {
  if (inputAmount <= 0n) throw new RangeError('inputAmount must be positive');
  if (reserveIn <= 0n || reserveOut <= 0n) throw new RangeError('reserves must be positive');
  if (feeBps < 0 || feeBps >= 10000) throw new RangeError('feeBps must be in [0, 10000)');

  const feeMultiplier = BigInt(10000 - feeBps);
  const numerator = reserveOut * inputAmount * feeMultiplier;
  const denominator = reserveIn * 10000n + inputAmount * feeMultiplier;
  return numerator / denominator;
}

/**
 * Calculate the price impact of a swap as basis points.
 * Price impact = ((spotPrice - executionPrice) / spotPrice) * 10000
 */
export function calculatePriceImpactBps(
  inputAmount: bigint,
  outputAmount: bigint,
  reserveIn: bigint,
  reserveOut: bigint
): number {
  if (inputAmount <= 0n || outputAmount <= 0n) return 0;
  // Spot price: reserveOut / reserveIn (in units of outputAsset per inputAsset)
  // Execution price: outputAmount / inputAmount
  // Impact = (spotPrice - executionPrice) / spotPrice
  const spotNumerator = reserveOut * inputAmount * 10000n;
  const spotDenominator = reserveIn * outputAmount;
  if (spotDenominator === 0n) return 0;
  const impactBps = spotNumerator / spotDenominator;
  const result = Number(impactBps) - 10000;
  return Math.max(0, result);
}

/**
 * LiquidityPoolClient manages interactions with Stellar AMM liquidity pools.
 */
export class LiquidityPoolClient {
  private readonly pools = new Map<string, LiquidityPool>();
  private readonly lpTokens = new Map<string, LpToken>();
  private readonly rewardPositions = new Map<string, PoolRewardPosition>();
  private readonly rewardConfigs = new Map<string, Required<PoolRewardConfig>>();
  private readonly options: Required<LiquidityPoolClientOptions>;

  constructor(options: LiquidityPoolClientOptions = {}) {
    this.options = {
      minLiquidityThreshold: options.minLiquidityThreshold ?? 1_000_000n,
      maxPriceImpactBps: options.maxPriceImpactBps ?? 200,
    };
  }

  /**
   * Register a pool with the client (e.g. populated from Horizon).
   * Issues the pool's LP token supply if not already present.
   */
  registerPool(pool: LiquidityPool): void {
    this.pools.set(pool.id, pool);
    if (!this.lpTokens.has(pool.id)) {
      this.lpTokens.set(pool.id, {
        poolId: pool.id,
        code: `LP-${pool.assetA.code}-${pool.assetB.code}`,
        totalSupply: pool.totalShares,
        holders: new Map(),
      });
    }
  }

  /**
   * Create and register a new liquidity pool, issuing its LP token.
   */
  createPool(params: {
    id: string;
    fee: number;
    assetA: { code: string; issuer?: string; amount: bigint };
    assetB: { code: string; issuer?: string; amount: bigint };
    lastUpdatedLedger?: number;
  }): LiquidityPool {
    if (this.pools.has(params.id)) {
      throw new Error(`Pool ${params.id} already exists`);
    }
    if (params.assetA.amount <= 0n || params.assetB.amount <= 0n) {
      throw new RangeError('initial pool reserves must be positive');
    }
    if (params.fee < 0 || params.fee >= 10000) {
      throw new RangeError('fee must be in [0, 10000)');
    }
    const totalShares = bigintSqrt(params.assetA.amount * params.assetB.amount);
    const pool: LiquidityPool = {
      id: params.id,
      fee: params.fee,
      assetA: { ...params.assetA },
      assetB: { ...params.assetB },
      totalShares,
      lastUpdatedLedger: params.lastUpdatedLedger ?? 0,
    };
    this.registerPool(pool);
    return pool;
  }

  /**
   * Retrieve the LP token issued for a pool.
   */
  getLpToken(poolId: string): LpToken | undefined {
    return this.lpTokens.get(poolId);
  }

  /**
   * LP token balance held by an account for a pool.
   */
  lpBalance(poolId: string, account: string): bigint {
    return this.lpTokens.get(poolId)?.holders.get(account) ?? 0n;
  }

  /**
   * Deposit assets into a pool, issuing LP tokens to `account`.
   */
  deposit(poolId: string, account: string, amountA: bigint, amountB: bigint): PoolDepositResult {
    const pool = this.pools.get(poolId);
    if (!pool) throw new Error(`Pool ${poolId} not found`);
    const result = this.simulateDeposit(poolId, amountA, amountB);
    pool.assetA.amount += amountA;
    pool.assetB.amount += amountB;
    pool.totalShares += result.sharesIssued;

    const token = this.lpTokens.get(poolId);
    if (token) {
      token.totalSupply = pool.totalShares;
      token.holders.set(account, (token.holders.get(account) ?? 0n) + result.sharesIssued);
    }
    this.ensureRewardPosition(poolId, account);
    this.settleRewards(poolId, account);
    const position = this.rewardPositions.get(this.rewardKey(poolId, account));
    if (position) position.shares += result.sharesIssued;
    return result;
  }

  /**
   * Withdraw LP shares from a pool, redeeming proportional reserves.
   */
  withdraw(poolId: string, account: string, shares: bigint): PoolWithdrawResult {
    const pool = this.pools.get(poolId);
    if (!pool) throw new Error(`Pool ${poolId} not found`);
    const token = this.lpTokens.get(poolId);
    const held = token?.holders.get(account) ?? 0n;
    if (token && shares > held) {
      throw new RangeError('shares exceed account balance');
    }
    const result = this.simulateWithdraw(poolId, shares);
    pool.assetA.amount -= result.receivedA;
    pool.assetB.amount -= result.receivedB;
    pool.totalShares -= shares;

    if (token) {
      token.totalSupply = pool.totalShares;
      token.holders.set(account, held - shares);
    }
    this.settleRewards(poolId, account);
    const position = this.rewardPositions.get(`${poolId}:${account}`);
    if (position) position.shares -= shares;
    return result;
  }

  /**
   * Configure reward emission for a pool.
   */
  configureRewards(poolId: string, config: PoolRewardConfig): void {
    if (!this.pools.has(poolId)) throw new Error(`Pool ${poolId} not found`);
    if (config.rewardRatePerSharePerMs < 0) {
      throw new RangeError('rewardRatePerSharePerMs must not be negative');
    }
    const positions = [...this.rewardPositions.values()].filter((p) => p.poolId === poolId);
    // Settle at the old rate first, then start the new rate from now.
    for (const position of positions) this.settleRewards(poolId, position.account);
    const now = config.now ?? Date.now;
    this.rewardConfigs.set(poolId, {
      rewardRatePerSharePerMs: config.rewardRatePerSharePerMs,
      now,
    });
    for (const position of positions) position.rewardDebt = now();
  }

  private rewardKey(poolId: string, account: string): string {
    return `${poolId}:${account}`;
  }

  private ensureRewardPosition(poolId: string, account: string): PoolRewardPosition {
    const key = this.rewardKey(poolId, account);
    let position = this.rewardPositions.get(key);
    if (!position) {
      const now = this.rewardConfigs.get(poolId)?.now ?? Date.now;
      position = { poolId, account, shares: 0n, rewardDebt: now(), claimable: 0 };
      this.rewardPositions.set(key, position);
    }
    return position;
  }

  private settleRewards(poolId: string, account: string): void {
    const config = this.rewardConfigs.get(poolId);
    const key = this.rewardKey(poolId, account);
    const position = this.rewardPositions.get(key);
    if (!config || !position) return;
    const now = config.now();
    const elapsed = Math.max(0, now - position.rewardDebt);
    position.claimable += Number(position.shares) * elapsed * config.rewardRatePerSharePerMs;
    position.rewardDebt = now;
  }

  /**
   * Pending (unclaimed) rewards for an account in a pool.
   */
  pendingRewards(poolId: string, account: string): number {
    const config = this.rewardConfigs.get(poolId);
    const position = this.rewardPositions.get(this.rewardKey(poolId, account));
    if (!config || !position) return 0;
    const elapsed = Math.max(0, config.now() - position.rewardDebt);
    return position.claimable + Number(position.shares) * elapsed * config.rewardRatePerSharePerMs;
  }

  /**
   * Claim accrued rewards for an account in a pool.
   */
  claimRewards(poolId: string, account: string): number {
    const config = this.rewardConfigs.get(poolId);
    if (!config) throw new Error(`Rewards not configured for pool ${poolId}`);
    const position = this.ensureRewardPosition(poolId, account);
    this.settleRewards(poolId, account);
    const claimed = position.claimable;
    position.claimable = 0;
    return claimed;
  }

  /**
   * Retrieve a registered pool by ID.
   */
  getPool(poolId: string): LiquidityPool | undefined {
    return this.pools.get(poolId);
  }

  /**
   * List all registered pool IDs.
   */
  listPoolIds(): string[] {
    return Array.from(this.pools.keys());
  }

  /**
   * Estimate the output of swapping inputAmount of assetA for assetB in the given pool.
   * Throws if pool not found or liquidity is below threshold.
   */
  estimateSwap(poolId: string, inputAsset: 'A' | 'B', inputAmount: bigint): SwapEstimate {
    const pool = this.pools.get(poolId);
    if (!pool) throw new Error(`Pool ${poolId} not found`);

    const [reserveIn, reserveOut, inCode, outCode] =
      inputAsset === 'A'
        ? [pool.assetA.amount, pool.assetB.amount, pool.assetA.code, pool.assetB.code]
        : [pool.assetB.amount, pool.assetA.amount, pool.assetB.code, pool.assetA.code];

    const totalLiquidity = pool.assetA.amount + pool.assetB.amount;
    if (totalLiquidity < this.options.minLiquidityThreshold) {
      throw new Error(`Pool ${poolId} liquidity ${totalLiquidity} below threshold ${this.options.minLiquidityThreshold}`);
    }

    const outputAmount = calculateSwapOutput(inputAmount, reserveIn, reserveOut, pool.fee);
    const priceImpactBps = calculatePriceImpactBps(inputAmount, outputAmount, reserveIn, reserveOut);
    const feeAmount = (inputAmount * BigInt(pool.fee)) / 10000n;

    if (priceImpactBps > this.options.maxPriceImpactBps) {
      throw new Error(
        `Price impact ${priceImpactBps} bps exceeds maximum allowed ${this.options.maxPriceImpactBps} bps for pool ${poolId}`
      );
    }

    return {
      poolId,
      inputAsset: inCode,
      outputAsset: outCode,
      inputAmount,
      outputAmount,
      priceImpactBps,
      fee: feeAmount,
    };
  }

  /**
   * Simulate a deposit into the pool, returning the shares issued.
   * Amounts are deposited proportional to pool reserves.
   */
  simulateDeposit(
    poolId: string,
    amountA: bigint,
    amountB: bigint
  ): PoolDepositResult {
    const pool = this.pools.get(poolId);
    if (!pool) throw new Error(`Pool ${poolId} not found`);
    if (amountA <= 0n || amountB <= 0n) throw new RangeError('deposit amounts must be positive');

    let sharesIssued: bigint;
    if (pool.totalShares === 0n) {
      // Initial deposit: shares = sqrt(amountA * amountB)
      sharesIssued = bigintSqrt(amountA * amountB);
    } else {
      // Pro-rata shares: min of both sides
      const sharesA = (amountA * pool.totalShares) / pool.assetA.amount;
      const sharesB = (amountB * pool.totalShares) / pool.assetB.amount;
      sharesIssued = sharesA < sharesB ? sharesA : sharesB;
    }

    return { poolId, sharesIssued, depositedA: amountA, depositedB: amountB };
  }

  /**
   * Simulate a withdrawal, returning the amounts received.
   */
  simulateWithdraw(poolId: string, shares: bigint): PoolWithdrawResult {
    const pool = this.pools.get(poolId);
    if (!pool) throw new Error(`Pool ${poolId} not found`);
    if (shares <= 0n) throw new RangeError('shares must be positive');
    if (shares > pool.totalShares) throw new RangeError('shares exceed total supply');

    const receivedA = (shares * pool.assetA.amount) / pool.totalShares;
    const receivedB = (shares * pool.assetB.amount) / pool.totalShares;

    return { poolId, sharesRedeemed: shares, receivedA, receivedB };
  }
}

/** Integer square root for bigint */
function bigintSqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('sqrt of negative');
  if (n === 0n) return 0n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}
