import { TokenStaking } from '../tokenStaking';

function clock(startAt = 0) {
  let current = startAt;
  return { now: () => current, advance: (ms: number) => (current += ms) };
}

describe('TokenStaking', () => {
  it('tracks staked amount for an account', () => {
    const staking = new TokenStaking({ rewardRatePerMs: 0.01 });
    staking.stake('alice', 100);
    expect(staking.stakedAmount('alice')).toBe(100);
  });

  it('accrues rewards linearly over elapsed time', () => {
    const c = clock();
    const staking = new TokenStaking({ rewardRatePerMs: 0.01, now: c.now });
    staking.stake('alice', 100);
    c.advance(10);
    expect(staking.pendingRewards('alice')).toBeCloseTo(100 * 10 * 0.01);
  });

  it('claimRewards settles and resets the claimable balance', () => {
    const c = clock();
    const staking = new TokenStaking({ rewardRatePerMs: 0.01, now: c.now });
    staking.stake('alice', 100);
    c.advance(10);
    const claimed = staking.claimRewards('alice');
    expect(claimed).toBeCloseTo(10);
    expect(staking.pendingRewards('alice')).toBe(0);
  });

  it('staking more adds to the existing position and preserves accrued rewards', () => {
    const c = clock();
    const staking = new TokenStaking({ rewardRatePerMs: 0.01, now: c.now });
    staking.stake('alice', 100);
    c.advance(10);
    staking.stake('alice', 50);
    expect(staking.stakedAmount('alice')).toBe(150);
    expect(staking.pendingRewards('alice')).toBeCloseTo(10);
  });

  it('unstake withdraws principal and settles pending rewards', () => {
    const c = clock();
    const staking = new TokenStaking({ rewardRatePerMs: 0.01, now: c.now });
    staking.stake('alice', 100);
    c.advance(10);
    const withdrawn = staking.unstake('alice', 40);
    expect(withdrawn).toBe(40);
    expect(staking.stakedAmount('alice')).toBe(60);
    expect(staking.pendingRewards('alice')).toBeCloseTo(10);
  });

  it('unstake rejects withdrawing more than is staked', () => {
    const staking = new TokenStaking({ rewardRatePerMs: 0.01 });
    staking.stake('alice', 50);
    expect(() => staking.unstake('alice', 100)).toThrow();
  });
});
