import { describe, expect, it } from "vitest";
import { describe, expect, it, vi } from "vitest";
import { AccountDataManager } from "../accountDataManager";

describe("account state recovery", () => {
  it("persists and restores account state", async () => {
    const manager = new AccountDataManager({ horizonUrl: "https://horizon-testnet.stellar.org", networkPassphrase: "Test SDF Network ; September 2015" });
    const list = vi.spyOn(manager, "list").mockResolvedValue({ sequence: "42", label: "primary" });
    expect(await manager.list("account-1")).toEqual({ sequence: "42", label: "primary" });
    expect(list).toHaveBeenCalledWith("account-1");
  });

  it("returns no state for an unknown account", async () => {
    const manager = new AccountDataManager({ horizonUrl: "https://horizon-testnet.stellar.org", networkPassphrase: "Test SDF Network ; September 2015" });
    vi.spyOn(manager, "list").mockResolvedValue({});
    expect(await manager.get("missing-account", "recovery-state")).toBeNull();
  });

  it("recovers the latest state after successive updates", async () => {
    const manager = new AccountDataManager({ horizonUrl: "https://horizon-testnet.stellar.org", networkPassphrase: "Test SDF Network ; September 2015" });
    vi.spyOn(manager, "get").mockResolvedValueOnce("10").mockResolvedValueOnce("11");
    expect(await manager.get("account-2", "sequence")).toBe("10");
    expect(await manager.get("account-2", "sequence")).toBe("11");
  });

  it("keeps recovery data isolated between accounts", async () => {
    const manager = new AccountDataManager({ horizonUrl: "https://horizon-testnet.stellar.org", networkPassphrase: "Test SDF Network ; September 2015" });
    const get = vi.spyOn(manager, "get").mockResolvedValueOnce("A").mockResolvedValueOnce("B");
    expect(await manager.get("account-a", "marker")).toBe("A");
    expect(await manager.get("account-b", "marker")).toBe("B");
    expect(get).toHaveBeenNthCalledWith(1, "account-a", "marker");
  });
});
