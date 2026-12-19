import { describe, expect, it, vi } from "vitest";
import { NetworkPassphraseValidator } from "../network/NetworkPassphraseValidator";
import { NetworkSwitcher } from "../network/NetworkSwitcher";

describe("network protocol support", () => {
  it("recognizes standard protocol networks and permits configured custom networks", () => {
    expect(NetworkPassphraseValidator.validatePassphrase("Test SDF Network ; September 2015").networkLabel).toBe("testnet");
    expect(NetworkPassphraseValidator.validatePassphrase("private-chain").valid).toBe(false);
    expect(NetworkPassphraseValidator.validatePassphrase("private-chain", { allowUnknown: true }).valid).toBe(true);
  });
  it("switches protocol network configuration and reinitializes RPC", async () => {
    const client = { emit: vi.fn(), options: { networks: { testnet: { rpcUrl: "https://test", networkPassphrase: "test" } } }, reinitializeRpc: vi.fn() };
    await NetworkSwitcher.switchNetwork("testnet", client, async () => {});
    expect(client.rpcUrl).toBe("https://test");
    expect(client.reinitializeRpc).toHaveBeenCalledOnce();
  });
});
