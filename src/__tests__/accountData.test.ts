import { describe, expect, it, vi, beforeEach } from "vitest";
import { AccountDataManager } from "../accountDataManager.js";

const { loadAccount, submitTransaction } = vi.hoisted(() => ({
  loadAccount: vi.fn(),
  submitTransaction: vi.fn(),
}));

vi.mock("@stellar/stellar-sdk", async () => {
  const actual = await vi.importActual<typeof import("@stellar/stellar-sdk")>("@stellar/stellar-sdk");
  return {
    ...actual,
    Horizon: { Server: vi.fn(() => ({ loadAccount, submitTransaction })) },
  };
});

describe("AccountDataManager", () => {
  let manager: AccountDataManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new AccountDataManager({ horizonUrl: "https://horizon.test", networkPassphrase: "test" });
  });

  it("decodes account data, returns null for a missing key, and lists values", async () => {
    loadAccount.mockResolvedValue({ data_attr: { name: Buffer.from("Ada").toString("base64") } });
    await expect(manager.get("GACCOUNT", "name")).resolves.toBe("Ada");
    await expect(manager.get("GACCOUNT", "missing")).resolves.toBeNull();
    await expect(manager.list("GACCOUNT")).resolves.toEqual({ name: "Ada" });
  });

  it("rejects keys and values above the protocol byte limit before submission", async () => {
    await expect(manager.set("GACCOUNT", "k".repeat(65), "v", "secret")).rejects.toThrow(/key.*64 bytes/);
    await expect(manager.set("GACCOUNT", "key", "v".repeat(65), "secret")).rejects.toThrow(/value.*64 bytes/);
    expect(submitTransaction).not.toHaveBeenCalled();
  });

  it("rejects a new key when the account already has 64 entries", async () => {
    const data_attr = Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`key${i}`, "dg=="]));
    loadAccount.mockResolvedValue({ data_attr });
    await expect(manager.set("GACCOUNT", "new", "value", "secret")).rejects.toThrow(/64 data entries/);
  });

  it("emits migration lifecycle events and reports absent requested keys as skipped", async () => {
    loadAccount.mockResolvedValue({ data_attr: { move: Buffer.from("value").toString("base64") } });
    const set = vi.spyOn(manager, "set").mockResolvedValue({ txHash: "tx" });
    const events: string[] = [];
    manager.onMigrationEvent((event) => events.push(event.type));
    const result = await manager.migrateData({
      sourceAccountId: "GSOURCE", destinationAccountId: "GDEST",
      sourceSignerSecret: "source", destinationSignerSecret: "destination", keys: ["move", "absent"],
    });
    expect(set).toHaveBeenCalledWith("GDEST", "move", "value", "destination");
    expect(result).toMatchObject({ migrated: 1, skipped: 1, failed: 0 });
    expect(events).toEqual(["start", "progress", "progress", "complete"]);
  });
});
