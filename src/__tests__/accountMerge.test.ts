import { describe, expect, it, vi } from "vitest";
import { AccountMergeDetector } from "../accounts/AccountMergeDetector.js";

describe("account merge behavior", () => {
  it("resolves merge chains to their final destination", async () => {
    const detector = new AccountMergeDetector({} as never, "https://horizon.test");
    (detector as never as { mergeCache: Map<string, string> }).mergeCache.set("GSOURCE", "GMIDDLE");
    (detector as never as { mergeCache: Map<string, string> }).mergeCache.set("GMIDDLE", "GDEST");
    await expect(detector.resolveMergeDestination("GSOURCE")).resolves.toBe("GDEST");
  });

  it("emits merge and reroute events once, and resolves the detected destination", async () => {
    const detector = new AccountMergeDetector({} as never, "https://horizon.test");
    const merge = vi.fn();
    const reroute = vi.fn();
    detector.on("merge", merge);
    detector.on("recipient:reroute", reroute);
    const operation = { created_at: "2026-01-01T00:00:00Z", source_account_sequence: "42" };
    const privateDetector = detector as never as { handleMergeDetected: (source: string, destination: string, op: unknown) => Promise<void> };
    await privateDetector.handleMergeDetected("GSOURCE", "GDEST", operation);
    await privateDetector.handleMergeDetected("GSOURCE", "GDEST2", operation);
    expect(merge).toHaveBeenCalledTimes(1);
    expect(merge).toHaveBeenCalledWith(expect.objectContaining({ source: "GSOURCE", destination: "GDEST" }));
    expect(reroute).toHaveBeenCalledWith({ oldAddress: "GSOURCE", newAddress: "GDEST" });
    await expect(detector.resolveMergeDestination("GSOURCE")).resolves.toBe("GDEST");
  });

  it("requires a destination trustline when an asset is specified", async () => {
    const detector = new AccountMergeDetector({} as never, "https://horizon.test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ balances: [] }) }));
    await expect(detector.validateDestination("GDEST", { code: "USD", issuer: "GISSUER" })).rejects.toThrow(/Missing required trustline/);
    vi.unstubAllGlobals();
  });
});
