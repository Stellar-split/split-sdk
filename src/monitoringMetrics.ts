/**
 * SDK monitoring and metrics: dashboards, alerting and historical data.
 *
 * Builds on {@link SdkMetricsCollector} to provide:
 *  - {@link MonitoringDashboard}: a snapshot view of current metric series.
 *  - {@link MetricsAlertManager}: threshold based alert rules with delivery.
 *  - {@link MetricsHistory}: bounded historical snapshots for trend analysis.
 */

import {
  SdkMetricsCollector,
  type MetricKind,
  type MetricSeriesSummary,
  type MetricsAggregate,
} from "./metricsCollection.js";

/** One panel of a monitoring dashboard. */
export interface DashboardPanel {
  name: string;
  kind: MetricKind;
  labels: Record<string, string>;
  count: number;
  last: number;
  mean: number;
  p95: number;
  min: number;
  max: number;
}

/** A rendered dashboard snapshot. */
export interface DashboardSnapshot {
  generatedAt: string;
  panels: DashboardPanel[];
  totals: Record<MetricKind, number>;
}

/** Builds dashboard snapshots from a metrics collector. */
export class MonitoringDashboard {
  constructor(private readonly collector: SdkMetricsCollector) {}

  /** Render the current collector state as dashboard panels. */
  snapshot(): DashboardSnapshot {
    const aggregate: MetricsAggregate = this.collector.aggregate();
    const panels: DashboardPanel[] = aggregate.series.map((series: MetricSeriesSummary) => ({
      name: series.name,
      kind: series.kind,
      labels: { ...series.labels },
      count: series.count,
      last: series.last,
      mean: series.mean,
      p95: series.p95,
      min: series.min,
      max: series.max,
    }));
    return {
      generatedAt: aggregate.generatedAt,
      panels,
      totals: { ...aggregate.totals },
    };
  }

  /** Look up a single panel by metric name (first matching series). */
  panel(name: string): DashboardPanel | undefined {
    return this.snapshot().panels.find((panel) => panel.name === name);
  }
}

/** Comparison used by an alert rule. */
export type AlertComparator = ">" | ">=" | "<" | "<=";

/** A threshold rule evaluated against aggregated metric series. */
export interface AlertRule {
  name: string;
  metric: string;
  comparator: AlertComparator;
  threshold: number;
  /** Which aggregate statistic to compare. Defaults to "last". */
  statistic?: "last" | "mean" | "p95" | "max" | "min";
  /** Optional label filter; all entries must match. */
  labels?: Record<string, string>;
}

/** A fired alert. */
export interface AlertNotification {
  rule: string;
  metric: string;
  value: number;
  threshold: number;
  comparator: AlertComparator;
  labels: Record<string, string>;
  firedAt: string;
}

/** Sink invoked whenever an alert fires. */
export type AlertSink = (alert: AlertNotification) => void;

function compare(value: number, comparator: AlertComparator, threshold: number): boolean {
  switch (comparator) {
    case ">":
      return value > threshold;
    case ">=":
      return value >= threshold;
    case "<":
      return value < threshold;
    case "<=":
      return value <= threshold;
  }
}

function labelsMatch(actual: Record<string, string>, expected?: Record<string, string>): boolean {
  if (!expected) return true;
  return Object.entries(expected).every(([key, value]) => actual[key] === value);
}

/** Evaluates alert rules against a collector and delivers fired alerts. */
export class MetricsAlertManager {
  private readonly rules: AlertRule[] = [];
  private readonly sinks: AlertSink[] = [];
  private readonly fired: AlertNotification[] = [];

  constructor(private readonly collector: SdkMetricsCollector) {}

  /** Register an alert rule. Returns this for chaining. */
  addRule(rule: AlertRule): this {
    this.rules.push(rule);
    return this;
  }

  /** Register a delivery sink for fired alerts. Returns this for chaining. */
  addSink(sink: AlertSink): this {
    this.sinks.push(sink);
    return this;
  }

  /** Alerts fired so far, oldest first. */
  notifications(): AlertNotification[] {
    return this.fired.map((alert) => ({ ...alert, labels: { ...alert.labels } }));
  }

  /** Evaluate every rule against the current aggregate and deliver matches. */
  evaluate(): AlertNotification[] {
    const aggregate = this.collector.aggregate();
    const firedNow: AlertNotification[] = [];

    for (const rule of this.rules) {
      const statistic = rule.statistic ?? "last";
      for (const series of aggregate.series) {
        if (series.name !== rule.metric) continue;
        if (!labelsMatch(series.labels, rule.labels)) continue;
        const value = series[statistic];
        if (!compare(value, rule.comparator, rule.threshold)) continue;

        const alert: AlertNotification = {
          rule: rule.name,
          metric: rule.metric,
          value,
          threshold: rule.threshold,
          comparator: rule.comparator,
          labels: { ...series.labels },
          firedAt: aggregate.generatedAt,
        };
        firedNow.push(alert);
        this.fired.push(alert);
        for (const sink of this.sinks) {
          sink(alert);
        }
      }
    }

    return firedNow;
  }
}

/** One historical point captured from a collector. */
export interface MetricsHistoryPoint {
  timestamp: string;
  totals: Record<MetricKind, number>;
  series: MetricSeriesSummary[];
}

/** Bounded history of metric snapshots for trend analysis. */
export class MetricsHistory {
  private readonly points: MetricsHistoryPoint[] = [];

  constructor(
    private readonly collector: SdkMetricsCollector,
    private readonly maxPoints = 100,
  ) {}

  /** Capture the current aggregate as a history point. */
  capture(): MetricsHistoryPoint {
    const aggregate = this.collector.aggregate();
    const point: MetricsHistoryPoint = {
      timestamp: aggregate.generatedAt,
      totals: { ...aggregate.totals },
      series: aggregate.series.map((series) => ({ ...series, labels: { ...series.labels } })),
    };
    this.points.push(point);
    if (this.points.length > this.maxPoints) {
      this.points.shift();
    }
    return point;
  }

  /** All captured points, oldest first. */
  all(): MetricsHistoryPoint[] {
    return this.points.map((point) => ({
      timestamp: point.timestamp,
      totals: { ...point.totals },
      series: point.series.map((series) => ({ ...series, labels: { ...series.labels } })),
    }));
  }

  /** Number of captured points. */
  get size(): number {
    return this.points.length;
  }

  /** Clear captured history. */
  clear(): void {
    this.points.length = 0;
  }
}
