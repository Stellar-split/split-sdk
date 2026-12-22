/** A single recorded token metric sample. */
export interface TokenMetricSample {
  asset: string;
  amount: number;
  timestamp: number;
}

/** Aggregate stats for one asset. */
export interface TokenMetricSummary {
  asset: string;
  count: number;
  total: number;
  average: number;
  min: number;
  max: number;
}

/** A single bucket in a time-series chart. */
export interface ChartPoint {
  bucket: number;
  value: number;
}

export interface TokenAnalyticsOptions {
  /** Width, in milliseconds, of each chart bucket. Defaults to 3_600_000 (1h). */
  bucketSizeMs?: number;
}

/**
 * Collects token-flow metrics and derives dashboard-style summaries and
 * chart-ready time series from them.
 */
export class TokenAnalyticsDashboard {
  private readonly bucketSizeMs: number;
  private readonly samples: TokenMetricSample[] = [];

  constructor(options: TokenAnalyticsOptions = {}) {
    const bucketSizeMs = options.bucketSizeMs ?? 3_600_000;
    if (!Number.isFinite(bucketSizeMs) || bucketSizeMs <= 0) {
      throw new Error('TokenAnalyticsDashboard: bucketSizeMs must be a positive finite number');
    }
    this.bucketSizeMs = bucketSizeMs;
  }

  /** Records one metric sample. */
  record(sample: TokenMetricSample): void {
    if (!Number.isFinite(sample.amount)) {
      throw new Error('TokenAnalyticsDashboard: amount must be a finite number');
    }
    this.samples.push(sample);
  }

  /** Total number of recorded samples across all assets. */
  getSampleCount(): number {
    return this.samples.length;
  }

  /** Returns the aggregate summary for a single asset, or `undefined` if
   * no samples were recorded for it. */
  getSummary(asset: string): TokenMetricSummary | undefined {
    const matching = this.samples.filter((s) => s.asset === asset);
    if (matching.length === 0) {
      return undefined;
    }
    const amounts = matching.map((s) => s.amount);
    const total = amounts.reduce((sum, v) => sum + v, 0);
    return {
      asset,
      count: matching.length,
      total,
      average: total / matching.length,
      min: Math.min(...amounts),
      max: Math.max(...amounts),
    };
  }

  /** Returns a dashboard: one summary per distinct asset seen so far. */
  getDashboard(): TokenMetricSummary[] {
    const assets = Array.from(new Set(this.samples.map((s) => s.asset)));
    return assets.map((asset) => this.getSummary(asset)!);
  }

  /** Returns a chart-ready time series of summed amounts per time bucket,
   * optionally filtered to one asset. */
  getChart(asset?: string): ChartPoint[] {
    const relevant = asset ? this.samples.filter((s) => s.asset === asset) : this.samples;
    const buckets = new Map<number, number>();
    for (const sample of relevant) {
      const bucket = Math.floor(sample.timestamp / this.bucketSizeMs) * this.bucketSizeMs;
      buckets.set(bucket, (buckets.get(bucket) ?? 0) + sample.amount);
    }
    return Array.from(buckets.entries())
      .sort(([a], [b]) => a - b)
      .map(([bucket, value]) => ({ bucket, value }));
  }

  /** Produces a plain-text report summarizing every tracked asset. */
  getReport(): string {
    const dashboard = this.getDashboard();
    if (dashboard.length === 0) {
      return 'No token activity recorded.';
    }
    return dashboard
      .map(
        (s) =>
          `${s.asset}: count=${s.count} total=${s.total} avg=${s.average.toFixed(4)} min=${s.min} max=${s.max}`,
      )
      .join('\n');
  }

  /** Clears all recorded samples. */
  reset(): void {
    this.samples.length = 0;
  }
}
