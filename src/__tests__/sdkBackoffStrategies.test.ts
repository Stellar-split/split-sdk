import {
  exponentialBackoff,
  linearBackoff,
  constantBackoff,
  customBackoff,
} from '../sdkBackoffStrategies';

describe('sdkBackoffStrategies', () => {
  it('exponentialBackoff doubles the delay each attempt and respects the cap', () => {
    const strategy = exponentialBackoff({ baseDelayMs: 100, maxDelayMs: 800 });
    expect([1, 2, 3, 4, 5, 6].map(strategy)).toEqual([100, 200, 400, 800, 800, 800]);

    const tripled = exponentialBackoff({ baseDelayMs: 10, factor: 3, maxDelayMs: 1000 });
    expect([1, 2, 3, 4, 5, 6].map(tripled)).toEqual([10, 30, 90, 270, 810, 1000]);

    const defaultCap = exponentialBackoff({ baseDelayMs: 100 });
    expect(defaultCap(100)).toBe(30000);

    expect(strategy(0)).toBe(100);
    expect(strategy(-3)).toBe(100);
    expect(strategy(NaN)).toBe(100);
  });

  it('linearBackoff and constantBackoff produce their expected sequences', () => {
    const linear = linearBackoff({ baseDelayMs: 50, maxDelayMs: 200 });
    expect([1, 2, 3, 4, 5].map(linear)).toEqual([50, 100, 150, 200, 200]);

    const constant = constantBackoff({ baseDelayMs: 75 });
    expect([1, 2, 10].map(constant)).toEqual([75, 75, 75]);

    const cappedConstant = constantBackoff({ baseDelayMs: 75, maxDelayMs: 50 });
    expect(cappedConstant(1)).toBe(50);
  });

  it('customBackoff supports user-defined strategies and clamps their results', () => {
    const strategy = customBackoff((attempt) => attempt * 7, { maxDelayMs: 100 });
    expect([1, 2, 3].map(strategy)).toEqual([7, 14, 21]);
    expect(strategy(100)).toBe(100);

    const negative = customBackoff(() => -50);
    expect(negative(1)).toBe(0);

    expect(() => customBackoff(undefined as never)).toThrow('strategy must be a function');
    const nonFinite = customBackoff(() => NaN);
    expect(() => nonFinite(1)).toThrow('non-finite delay');
  });

  it('jitter stays within bounds and is deterministic with an injected random source', () => {
    const low = exponentialBackoff({ baseDelayMs: 100, jitter: 0.5, random: () => 0 });
    const mid = exponentialBackoff({ baseDelayMs: 100, jitter: 0.5, random: () => 0.5 });
    const high = exponentialBackoff({ baseDelayMs: 100, jitter: 0.5, random: () => 1 });
    expect(low(1)).toBe(50);
    expect(mid(1)).toBe(100);
    expect(high(1)).toBe(150);

    const capped = exponentialBackoff({
      baseDelayMs: 100,
      maxDelayMs: 120,
      jitter: 1,
      random: () => 1,
    });
    expect(capped(1)).toBe(120);

    const linear = linearBackoff({ baseDelayMs: 10, jitter: 0.25, random: () => 0 });
    expect(linear(4)).toBe(30);
    const constant = constantBackoff({ baseDelayMs: 10, jitter: 0.25, random: () => 1 });
    expect(constant(1)).toBe(12.5);
  });

  it('rejects invalid options', () => {
    for (const factory of [exponentialBackoff, linearBackoff, constantBackoff]) {
      expect(() => factory({ baseDelayMs: 0 })).toThrow('baseDelayMs');
      expect(() => factory({ baseDelayMs: -5 })).toThrow('baseDelayMs');
      expect(() => factory({ baseDelayMs: NaN })).toThrow('baseDelayMs');
      expect(() => factory({ baseDelayMs: 100, maxDelayMs: 0 })).toThrow('maxDelayMs');
      expect(() => factory({ baseDelayMs: 100, jitter: -0.1 })).toThrow('jitter');
      expect(() => factory({ baseDelayMs: 100, jitter: 1.5 })).toThrow('jitter');
    }
    expect(() => exponentialBackoff({ baseDelayMs: 100, factor: 0.5 })).toThrow('factor');
    expect(() => exponentialBackoff({ baseDelayMs: 100, factor: NaN })).toThrow('factor');
    expect(() => customBackoff(() => 1, { maxDelayMs: -1 })).toThrow('maxDelayMs');
  });

  it('computes delays in constant time without overflow for large attempts', () => {
    const strategy = exponentialBackoff({ baseDelayMs: 100, maxDelayMs: 5000, jitter: 0.5 });
    const huge = strategy(10000);
    expect(Number.isFinite(huge)).toBe(true);
    expect(huge).toBeLessThanOrEqual(5000);
    expect(huge).toBeGreaterThanOrEqual(2500);

    const start = Date.now();
    let total = 0;
    for (let i = 1; i <= 100000; i++) {
      total += strategy(i);
    }
    expect(Date.now() - start).toBeLessThan(1000);
    expect(total).toBeGreaterThan(0);
  });
});