import { describe, expect, it } from "vitest";
import { SdkMetricsCollector } from "../metricsCollection.js";

describe("code coverage analysis reporting (Issue #1442)", () => {
  it("aggregates recorded observations into a report with percentiles", () => {
    const metrics = new SdkMetricsCollector({ now: () => 1_700_000_000_000 });
    metrics.record("rpc.duration", 10, "timing", { method: "getInvoice" });
    metrics.record("rpc.duration", 20, "timing", { method: "getInvoice" });
    metrics.record("rpc.duration", 30, "timing", { method: "getInvoice" });

    const report = metrics.report();
    const series = report.aggregate.series[0];

    expect(report.collection.totalEvents).toBe(3);
    expect(series).toMatchObject({
      name: "rpc.duration",
      kind: "timing",
      count: 3,
      min: 10,
      max: 30,
      mean: 20,
      p95: 29,
    });
    expect(report.generatedAt).toBe("2023-11-14T22:13:20.000Z");
  });

  it("enforces configured series and observation retention bounds", () => {
    const metrics = new SdkMetricsCollector({
      maxSeries: 1,
      maxObservationsPerSeries: 2,
      maxTrackedEvents: 2,
      now: () => 0,
    });
    metrics.record("first", 1, "counter");
    metrics.record("first", 2, "counter");
    metrics.record("first", 3, "counter");
    metrics.record("second", 4, "gauge");

    const report = metrics.report();

    expect(metrics.size).toBe(1);
    expect(report.collection.totalEvents).toBe(4);
    expect(report.collection.trackedEvents).toBe(2);
    expect(report.collection.trackedEventsTruncated).toBe(true);
    expect(report.aggregate.series[0]).toMatchObject({ name: "second", count: 1 });
  });

  it("ignores non-finite observations and supports disabling collection", () => {
    const metrics = new SdkMetricsCollector();
    metrics.record("valid", 1, "counter");
    metrics.record("invalid", Number.NaN, "counter");
    metrics.setEnabled(false);
    metrics.record("disabled", 2, "counter");

    expect(metrics.events).toBe(1);
    expect(metrics.report().aggregate.series.map(({ name }) => name)).toEqual([
      "valid",
    ]);
  });
});
