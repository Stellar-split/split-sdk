import { afterEach, describe, expect, it, vi } from "vitest";
import { SdkMetricsCollector } from "../metricsCollection.js";
import { StreamHealthProbe, type MonitoredStream } from "../streamHealthProbe.js";

function streamStub() {
  const listeners = new Map<string, (event: unknown) => void>();
  const stream: MonitoredStream = {
    close: vi.fn(),
    on: (event, handler) => { listeners.set(event, handler); },
    off: (event) => { listeners.delete(event); },
  };
  return { stream, listeners };
}

describe("network monitoring", () => {
  afterEach(() => vi.useRealTimers());

  it("records network request latency as a timing metric", () => {
    const metrics = new SdkMetricsCollector();
    metrics.record("network.latency", 42, "timing", { endpoint: "horizon" });
    expect(metrics.report().aggregate.series).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "network.latency", kind: "timing", last: 42, labels: { endpoint: "horizon" } }),
    ]));
  });

  it("aggregates observations into latency statistics", () => {
    const metrics = new SdkMetricsCollector();
    [10, 20, 30].forEach((ms) => metrics.record("network.latency", ms, "timing"));
    expect(metrics.aggregate().series[0]).toMatchObject({ count: 3, min: 10, max: 30, mean: 20, p50: 20 });
  });

  it("does not record non-finite metric values", () => {
    const metrics = new SdkMetricsCollector();
    metrics.record("network.latency", Number.NaN, "timing");
    expect(metrics.events).toBe(0);
    expect(metrics.size).toBe(0);
  });

  it("reports healthy streams as active until the stall threshold", () => {
    vi.useFakeTimers();
    const { stream } = streamStub();
    const onStall = vi.fn();
    const activeProbe = new StreamHealthProbe({ stalledThresholdMs: 100, checkIntervalMs: 25, onStall });
    activeProbe.attach("stream-1", stream);
    vi.advanceTimersByTime(75);
    expect(onStall).not.toHaveBeenCalled();
    activeProbe.detach("stream-1");
  });

  it("notifies when a stream exceeds its stall threshold", () => {
    vi.useFakeTimers();
    const onStall = vi.fn();
    const probe = new StreamHealthProbe({ stalledThresholdMs: 50, checkIntervalMs: 10, onStall });
    const { stream } = streamStub();
    probe.attach("stalled", stream);
    vi.advanceTimersByTime(50);
    expect(onStall).toHaveBeenCalledWith("stalled");
    probe.detach("stalled");
  });

  it("refreshes the health clock when a stream event arrives", () => {
    vi.useFakeTimers();
    const onStall = vi.fn();
    const probe = new StreamHealthProbe({ stalledThresholdMs: 50, checkIntervalMs: 10, onStall });
    const { stream, listeners } = streamStub();
    probe.attach("active", stream);
    vi.advanceTimersByTime(40);
    listeners.get("message")?.({ data: "heartbeat" });
    vi.advanceTimersByTime(40);
    expect(onStall).not.toHaveBeenCalled();
    probe.detach("active");
  });

  it("auto-resets stalled streams and resumes from their cursor", () => {
    vi.useFakeTimers();
    const { stream: first } = streamStub();
    const { stream: replacement } = streamStub();
    const streamFactory = vi.fn(() => replacement);
    const probe = new StreamHealthProbe({ stalledThresholdMs: 10, checkIntervalMs: 5, autoReset: true, streamFactory });
    probe.attach("reset-me", first);
    vi.advanceTimersByTime(10);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(streamFactory).toHaveBeenCalledWith("reset-me", null);
    probe.detach("reset-me");
  });
});
