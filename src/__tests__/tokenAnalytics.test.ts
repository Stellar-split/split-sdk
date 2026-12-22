import { TokenAnalyticsDashboard } from '../tokenAnalytics';

describe('TokenAnalyticsDashboard', () => {
  it('records samples and tracks the sample count', () => {
    const dash = new TokenAnalyticsDashboard();
    dash.record({ asset: 'XLM', amount: 10, timestamp: 0 });
    dash.record({ asset: 'XLM', amount: 20, timestamp: 1000 });
    expect(dash.getSampleCount()).toBe(2);
  });

  it('rejects non-finite amounts', () => {
    const dash = new TokenAnalyticsDashboard();
    expect(() => dash.record({ asset: 'XLM', amount: NaN, timestamp: 0 })).toThrow();
  });

  it('computes per-asset summaries', () => {
    const dash = new TokenAnalyticsDashboard();
    dash.record({ asset: 'XLM', amount: 10, timestamp: 0 });
    dash.record({ asset: 'XLM', amount: 30, timestamp: 1000 });
    const summary = dash.getSummary('XLM')!;
    expect(summary.count).toBe(2);
    expect(summary.total).toBe(40);
    expect(summary.average).toBe(20);
    expect(summary.min).toBe(10);
    expect(summary.max).toBe(30);
  });

  it('returns undefined for an asset with no samples', () => {
    const dash = new TokenAnalyticsDashboard();
    expect(dash.getSummary('USDC')).toBeUndefined();
  });

  it('builds a dashboard across multiple assets', () => {
    const dash = new TokenAnalyticsDashboard();
    dash.record({ asset: 'XLM', amount: 10, timestamp: 0 });
    dash.record({ asset: 'USDC', amount: 5, timestamp: 0 });
    const dashboard = dash.getDashboard();
    expect(dashboard.map((s) => s.asset).sort()).toEqual(['USDC', 'XLM']);
  });

  it('buckets samples into a chart time series', () => {
    const dash = new TokenAnalyticsDashboard({ bucketSizeMs: 1000 });
    dash.record({ asset: 'XLM', amount: 10, timestamp: 0 });
    dash.record({ asset: 'XLM', amount: 5, timestamp: 500 });
    dash.record({ asset: 'XLM', amount: 7, timestamp: 1500 });
    const chart = dash.getChart('XLM');
    expect(chart).toEqual([
      { bucket: 0, value: 15 },
      { bucket: 1000, value: 7 },
    ]);
  });

  it('produces a readable report and resets cleanly', () => {
    const dash = new TokenAnalyticsDashboard();
    expect(dash.getReport()).toBe('No token activity recorded.');
    dash.record({ asset: 'XLM', amount: 10, timestamp: 0 });
    expect(dash.getReport()).toContain('XLM');
    dash.reset();
    expect(dash.getSampleCount()).toBe(0);
  });
});
