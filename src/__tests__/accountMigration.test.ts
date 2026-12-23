import { describe, expect, it, vi, beforeEach } from "vitest";
import { AccountMigrationManager } from "../accountMigration.js";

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

function accountWith(entries: Record<string, string>) {
  const data_attr: Record<string, string> = {};
  for (const [key, value] of Object.entries(entries)) {
    data_attr[key] = Buffer.from(value).toString("base64");
  }
  return { data_attr };
}

describe("AccountMigrationManager", () => {
  let manager: AccountMigrationManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new AccountMigrationManager({
      horizonUrl: "https://horizon.test",
      networkPassphrase: "test",
    });
  });

  it("migrates all source entries to the destination account", async () => {
    loadAccount.mockResolvedValue(accountWith({ a: "1", b: "2" }));
    const set = vi.spyOn(manager.dataManager, "set").mockResolvedValue({ txHash: "tx" });

    const result = await manager.migrate({
      sourceAccountId: "GSOURCE",
      destinationAccountId: "GDEST",
      sourceSignerSecret: "source",
      destinationSignerSecret: "destination",
    });

    expect(set).toHaveBeenCalledWith("GDEST", "a", "1", "destination");
    expect(set).toHaveBeenCalledWith("GDEST", "b", "2", "destination");
    expect(result.migrated).toBe(2);
    expect(result.failed).toBe(0);
  });

  it("verifies the destination holds every migrated entry", async () => {
    loadAccount.mockResolvedValue(accountWith({ a: "1" }));
    vi.spyOn(manager.dataManager, "set").mockResolvedValue({ txHash: "tx" });

    const result = await manager.migrate({
      sourceAccountId: "GSOURCE",
      destinationAccountId: "GDEST",
      sourceSignerSecret: "source",
      destinationSignerSecret: "destination",
    });

    expect(result.verification).toEqual({ verified: true, matched: ["a"], mismatched: [] });
  });

  it("reports mismatched entries when the destination value differs", async () => {
    loadAccount.mockResolvedValue(accountWith({ a: "1", b: "other" }));
    const result = await manager.verify("GDEST", { a: "1", b: "2" });
    expect(result).toEqual({ verified: false, matched: ["a"], mismatched: ["b"] });
  });

  it("deletes source entries when deleteSource is enabled", async () => {
    loadAccount.mockResolvedValue(accountWith({ a: "1" }));
    vi.spyOn(manager.dataManager, "set").mockResolvedValue({ txHash: "tx" });
    const del = vi.spyOn(manager.dataManager, "delete").mockResolvedValue({ txHash: "tx" });

    await manager.migrate({
      sourceAccountId: "GSOURCE",
      destinationAccountId: "GDEST",
      sourceSignerSecret: "source",
      destinationSignerSecret: "destination",
      deleteSource: true,
    });

    expect(del).toHaveBeenCalledWith("GSOURCE", "a", "source");
  });

  it("rolls back a migration by restoring source and clearing destination", async () => {
    loadAccount.mockResolvedValue(accountWith({ a: "1" }));
    const set = vi.spyOn(manager.dataManager, "set").mockResolvedValue({ txHash: "tx" });
    const del = vi.spyOn(manager.dataManager, "delete").mockResolvedValue({ txHash: "tx" });

    await manager.migrate({
      sourceAccountId: "GSOURCE",
      destinationAccountId: "GDEST",
      sourceSignerSecret: "source",
      destinationSignerSecret: "destination",
    });
    set.mockClear();

    const results = await manager.rollback("GSOURCE", "GDEST", "source", "destination");

    expect(set).toHaveBeenCalledWith("GSOURCE", "a", "1", "source");
    expect(del).toHaveBeenCalledWith("GDEST", "a", "destination");
    expect(results).toEqual([{ key: "a", status: "migrated" }]);
  });

  it("throws when rolling back an unknown migration", async () => {
    await expect(
      manager.rollback("GSOURCE", "GDEST", "source", "destination"),
    ).rejects.toThrow(/no migration snapshot/);
  });

  it("captures per-key failures without aborting the migration", async () => {
    loadAccount.mockResolvedValue(accountWith({ a: "1", b: "2" }));
    vi.spyOn(manager.dataManager, "set")
      .mockResolvedValueOnce({ txHash: "tx" })
      .mockRejectedValueOnce(new Error("boom"));

    const result = await manager.migrate({
      sourceAccountId: "GSOURCE",
      destinationAccountId: "GDEST",
      sourceSignerSecret: "source",
      destinationSignerSecret: "destination",
    });

    expect(result.migrated).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.entries.find((e) => e.key === "b")?.status).toBe("failed");
  });
});
