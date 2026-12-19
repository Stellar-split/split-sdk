import { describe, expect, it } from "vitest";
import { ProfilerSession } from "../profiler.js";

describe("performance testing and profiling (#1440)", () => {
  it("records a session and emits a valid speedscope profile", () => {
    const profiler = new ProfilerSession({ name: "performance-test" });

    profiler.start();
    profiler.stop();

    const report = profiler.getReport();
    const speedscope = profiler.report();

    expect(report.sessions).toHaveLength(1);
    expect(report.sessions[0].stoppedAt).toBeGreaterThanOrEqual(report.sessions[0].startedAt);
    expect(speedscope.name).toBe("performance-test");
    expect(speedscope.version).toBe("0.6.0");
    expect(speedscope.shared.frames).toEqual([]);
    expect(speedscope.profiles).toHaveLength(1);
  });

  it("keeps stop idempotent when recording is inactive", () => {
    const profiler = new ProfilerSession();

    expect(profiler.stop().sessions).toEqual([]);
    profiler.start();
    profiler.stop();
    expect(profiler.stop().sessions).toHaveLength(1);
  });

  it("creates a distinct profile for each recording session", () => {
    const profiler = new ProfilerSession();

    profiler.start();
    profiler.stop();
    profiler.start();
    profiler.stop();

    expect(profiler.getReport().sessions).toHaveLength(2);
    expect(profiler.report().profiles).toHaveLength(2);
  });
});
