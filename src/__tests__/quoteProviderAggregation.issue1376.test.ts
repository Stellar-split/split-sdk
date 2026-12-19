import { describe, expect, it, vi } from 'vitest';
import { PriceOracle, type OracleProvider } from '../priceOracle.js';

const provider = (name: string, price: number): OracleProvider => ({
  name,
  fetcher: vi.fn(async () => ({ price })),
});

describe('multi-provider quote aggregation (#1376)', () => {
  it('queries every provider and selects an aggregate around the median', async () => {
    const low = provider('low', 2);
    const middle = provider('middle', 4);
    const high = provider('high', 6);
    const oracle = new PriceOracle([low, middle, high]);

    const quote = await oracle.fetchPrice('XLM');

    expect([low.fetcher, middle.fetcher, high.fetcher].every((fetcher) =>
      vi.mocked(fetcher).mock.calls.length === 1,
    )).toBe(true);
    expect(quote).toMatchObject({ symbol: 'XLM', price: 4 });
  });

  it('filters a deviating provider before aggregating the remaining rates', async () => {
    const oracle = new PriceOracle(
      [provider('a', 10), provider('b', 11), provider('outlier', 100)],
      { maxDeviation: 0.1 },
    );

    await expect(oracle.fetchPrice('USDC')).resolves.toMatchObject({
      symbol: 'USDC',
      price: 10.5,
    });
  });

  it('requires enough valid provider responses and records provider failures', async () => {
    const failing = { name: 'offline', fetcher: vi.fn(async () => { throw new Error('offline'); }) };
    const valid = provider('online', 3);
    const oracle = new PriceOracle([failing, valid], { minProviders: 2 });

    await expect(oracle.fetchPrice('XLM')).rejects.toThrow(/Insufficient valid oracle prices/);
    expect(oracle.getProviderStats()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'offline', failures: 1, lastError: 'offline' }),
      expect.objectContaining({ name: 'online', successes: 1 }),
    ]));
  });

  it('returns one selected quote per requested symbol in input order', async () => {
    const oracle = new PriceOracle([{
      name: 'provider',
      fetcher: async (symbol) => ({ price: symbol === 'XLM' ? 0.12 : 1 }),
    }]);

    await expect(oracle.fetchPrices(['XLM', 'USDC'])).resolves.toMatchObject([
      { symbol: 'XLM', price: 0.12 },
      { symbol: 'USDC', price: 1 },
    ]);
  });
});
