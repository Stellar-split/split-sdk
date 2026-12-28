import { describe, expect, it } from "vitest";
import { LoadTester, computeLatencyStats } from "../loadTesting.js";

describe("load and stress testing (Issue #1443)", () => {
  it("simulates concurrent work and captures throughput and latency metrics", async () => {
    const tester = new LoadTester();
    let active = 0;
    let peakActive = 0;

    const report = await tester.run(
      { name: "invoice-load", concurrency: 4, iterations: 24 },
      async () => {
        active += 1;
        peakActive = Math.max(peakActive, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        active -= 1;
      },
    );

    expect(peakActive).toBeGreaterThan(1);
    expect(report.totalIterations).toBe(24);
    expect(report.successCount).toBe(24);
    expect(report.failureCount).toBe(0);
    expect(report.throughputRps).toBeGreaterThan(0);
    expect(report.latency.max).toBeGreaterThanOrEqual(report.latency.min);
  });

  it("captures failure rate and error breakdown under stress", async () => {
    const report = await new LoadTester().run(
      { concurrency: 3, iterations: 12 },
      async ({ iteration }) => {
        if (iteration % 3 === 0) throw new Error("RPC unavailable");
      },
    );

    expect(report.totalIterations).toBe(12);
    expect(report.successCount).toBe(8);
    expect(report.failureCount).toBe(4);
    expect(report.errorRate).toBe(0.3333); // rounded to 4 dp
    expect(report.errorBreakdown["RPC unavailable"]).toBe(4);
  });

  it("computes stable percentile statistics from latency samples", () => {
    expect(computeLatencyStats([5, 10, 15, 20])).toMatchObject({
      min: 5,
      max: 20,
      mean: 12.5,
      median: 10, // nearest-rank percentiles
      p95: 20,
    });
  });
});
