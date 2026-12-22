export interface StakingOptions {
  /** Reward rate, in reward units per staked unit per millisecond. */
  rewardRatePerMs: number;
  /** Clock override, for deterministic tests. Defaults to `Date.now`. */
  now?: () => number;
}

interface StakePosition {
  amount: number;
  stakedAt: number;
  /** Rewards already settled into `claimable` before the current period. */
  claimable: number;
}

/**
 * Client-side accounting for a staking position: tracks staked amount and
 * accrues rewards linearly over time at a fixed rate. This mirrors the
 * staking contract's accounting so callers can show pending rewards
 * without round-tripping to the chain on every render.
 */
export class TokenStaking {
  private readonly rewardRatePerMs: number;
  private readonly now: () => number;
  private readonly positions = new Map<string, StakePosition>();

  constructor(options: StakingOptions) {
    if (options.rewardRatePerMs < 0) {
      throw new Error('TokenStaking: rewardRatePerMs must not be negative');
    }
    this.rewardRatePerMs = options.rewardRatePerMs;
    this.now = options.now ?? Date.now;
  }

  /** Stakes `amount` for `account`, adding to any existing position
   * (settling its accrued rewards first). */
  stake(account: string, amount: number): void {
    if (amount <= 0) {
      throw new Error('TokenStaking: amount must be positive');
    }
    const existing = this.positions.get(account);
    const now = this.now();
    if (existing) {
      const accrued = this.accrue(existing, now);
      this.positions.set(account, { amount: existing.amount + amount, stakedAt: now, claimable: accrued });
    } else {
      this.positions.set(account, { amount, stakedAt: now, claimable: 0 });
    }
  }

  private accrue(position: StakePosition, now: number): number {
    const elapsed = Math.max(0, now - position.stakedAt);
    return position.claimable + position.amount * elapsed * this.rewardRatePerMs;
  }

  /** Currently staked principal for `account` (excludes rewards). */
  stakedAmount(account: string): number {
    return this.positions.get(account)?.amount ?? 0;
  }

  /** Total accrued (unclaimed) reward for `account` as of now. */
  pendingRewards(account: string): number {
    const position = this.positions.get(account);
    return position ? this.accrue(position, this.now()) : 0;
  }

  /** Settles and returns accrued rewards, resetting the claimable balance
   * to zero without affecting the staked principal. */
  claimRewards(account: string): number {
    const position = this.positions.get(account);
    if (!position) {
      return 0;
    }
    const now = this.now();
    const accrued = this.accrue(position, now);
    this.positions.set(account, { ...position, stakedAt: now, claimable: 0 });
    return accrued;
  }

  /** Unstakes up to `amount` (default: the full position), returning the
   * principal withdrawn and settling any pending rewards into the
   * position's claimable balance first. Throws if `amount` exceeds the
   * staked principal. */
  unstake(account: string, amount?: number): number {
    const position = this.positions.get(account);
    if (!position) {
      return 0;
    }
    const withdraw = amount ?? position.amount;
    if (withdraw > position.amount) {
      throw new Error('TokenStaking: cannot unstake more than is staked');
    }
    const now = this.now();
    const accrued = this.accrue(position, now);
    const remaining = position.amount - withdraw;
    this.positions.set(account, { amount: remaining, stakedAt: now, claimable: accrued });
    return withdraw;
  }
}
