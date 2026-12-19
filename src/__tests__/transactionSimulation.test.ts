import { describe, expect, it, vi } from "vitest";
import { TransactionSimulator } from "../transactionSimulator.js";

describe("transaction simulation", () => {
  it("returns a successful preview with resource usage and events", async () => {
    const simulateFn = vi.fn().mockResolvedValue({
      success: true,
      cpuInstructions: "1200",
      memoryBytes: "640",
      minResourceFee: "25",
      events: [{ topic: ["payment", "created"], data: { amount: "5" } }],
    });
    const simulator = new TransactionSimulator({ simulateFn, enableCache: false });

    const preview = await simulator.simulateTransaction("valid-xdr", { id: "preview-1" });

    expect(simulateFn).toHaveBeenCalledWith("valid-xdr");
    expect(preview).toMatchObject({ simulationId: "preview-1", status: "success" });
    expect(preview.resourceUsage).toMatchObject({ cpuInstructions: 1200n, memoryBytes: 640n, minResourceFee: 25n });
    expect(preview.events).toHaveLength(1);
  });

  it("detects insufficient funds and includes a useful recommendation", async () => {
    const simulator = new TransactionSimulator({
      enableCache: false,
      simulateFn: async () => ({ success: false, error: "insufficient funds for payment" }),
    });

    const report = await simulator.simulate("tx-underfunded");

    expect(report.status).toBe("failed");
    expect(report.errors[0]).toMatchObject({ code: "INSUFFICIENT_FUNDS", phase: "execution" });
    expect(report.recommendations.length).toBeGreaterThan(0);
  });

  it("converts simulator exceptions into an error report", async () => {
    const simulator = new TransactionSimulator({
      enableCache: false,
      simulateFn: async () => { throw new Error("RPC unavailable"); },
    });

    const report = await simulator.simulate("tx-rpc-error");

    expect(report.status).toBe("error");
    expect(report.errors[0]?.message).toContain("RPC unavailable");
  });

  it("rejects an empty transaction before calling the simulator", async () => {
    const simulateFn = vi.fn();
    const simulator = new TransactionSimulator({ simulateFn });

    const report = await simulator.simulate(" ");

    expect(report.status).toBe("error");
    expect(report.errors[0]?.code).toBe("INVALID_TRANSACTION");
    expect(simulateFn).not.toHaveBeenCalled();
  });

  it("does not call the simulator again for a cached transaction", async () => {
    const simulateFn = vi.fn().mockResolvedValue({ success: true });
    const simulator = new TransactionSimulator({ simulateFn, enableCache: true });

    const first = await simulator.simulate("same-xdr");
    const second = await simulator.simulate("same-xdr");

    expect(simulateFn).toHaveBeenCalledTimes(1);
    expect(second.simulationId).toBe(first.simulationId);
  });

  it("aggregates status and detected error counts", async () => {
    const simulator = new TransactionSimulator({
      enableCache: false,
      simulateFn: async (xdr) => xdr === "bad" ? { success: false, error: "unauthorized" } : { success: true },
    });

    await simulator.simulateTransaction("ok");
    await simulator.simulateTransaction("bad");

    expect(simulator.getSimulationStats()).toMatchObject({
      totalSimulations: 2,
      successCount: 1,
      failedCount: 1,
      errorCodeHistogram: { AUTH_FAILED: 1 },
    });
  });

  it("includes a diff against a supplied baseline preview", async () => {
    const simulator = new TransactionSimulator({ enableCache: false, simulateFn: async () => ({ success: true }) });
    const baseline = await simulator.simulateTransaction("baseline", { id: "baseline" });

    const current = await simulator.simulateTransaction("current", { id: "current", baseline });

    expect(current.diff).toMatchObject({ identical: true, statusChanged: false, newErrorCodes: [], resolvedErrorCodes: [] });
  });
});
