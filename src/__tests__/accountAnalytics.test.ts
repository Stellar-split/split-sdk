import { describe, expect, it } from "vitest";
import { AnalyticsTracker } from "../analyticsTracking";

describe("account analytics and reporting", () => {
  it("does not collect account events until tracking is enabled", () => {
    const tracker = new AnalyticsTracker();
    tracker.trackEvent({ name: "account.loaded", category: "account" });
    expect(tracker.getReport().totalEvents).toBe(0);
  });

  it("collects metrics and groups events by category", () => {
    const tracker = new AnalyticsTracker({ enabled: true, privacy: { respectDoNotTrack: false } });
    tracker.trackEvent({ name: "account.loaded", category: "account", timestamp: 123 });
    tracker.recordMetric("accounts_read", 2);
    const report = tracker.generateReport();
    expect(report.totalEvents).toBe(1);
    expect(report.eventsByCategory.account).toBe(1);
    expect(report.metrics.accounts_read).toBe(2);
    expect(report.events[0]?.timestamp).toBe(123);
    tracker.stopAutoFlush();
  });

  it("reports method calls, errors and durations", () => {
    const tracker = new AnalyticsTracker({ enabled: true, privacy: { respectDoNotTrack: false } });
    tracker.recordMethod("loadAccount", 10, true);
    tracker.recordMethod("loadAccount", 30, false);
    expect(tracker.generateReport()).toMatchObject({ totalMethodCalls: 2, totalErrors: 1, overallErrorRate: 0.5,
      methods: { loadAccount: { calls: 2, errors: 1, avgDurationMs: 20, minDurationMs: 10, maxDurationMs: 30 } } });
    tracker.stopAutoFlush();
  });

  it("flushes a report to its reporter and resets collected events", async () => {
    let capturedEvents = -1;
    const tracker = new AnalyticsTracker({ enabled: true, privacy: { respectDoNotTrack: false }, onReport: report => { capturedEvents = report.totalEvents; } });
    tracker.trackEvent({ name: "account.updated", category: "account" });
    const report = await tracker.flush();
    expect(report?.totalEvents).toBe(1);
    expect(capturedEvents).toBe(1);
    expect(tracker.generateReport().totalEvents).toBe(0);
    tracker.stopAutoFlush();
  });
});
