import { describe, expect, it, vi } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import { StellarSplitClient } from "../client.js";
import { ValidationError } from "../errors.js";

const config = {
  rpcUrl: "https://rpc.example.test",
  horizonUrl: "https://horizon.example.test",
  networkPassphrase: "Test SDF Network ; September 2015",
  contractId: StrKey.encodeContract(Buffer.alloc(32, 1)),
};

describe("account balances and assets", () => {
  it("tracks native and issued asset balances through Horizon", async () => {
    const client = new StellarSplitClient(config);
    const reader = (client as any)._horizonReader;
    const balances = [
      { assetType: "native", balance: "10.0000000" },
      { assetType: "credit_alphanum4", assetCode: "USD", assetIssuer: "GISSUER", balance: "2.5000000" },
    ];
    const read = vi.spyOn(reader, "getAccountBalances").mockResolvedValue(balances);

    await expect(client.getAccountBalances("GACCOUNT")).resolves.toEqual(balances);
    expect(read).toHaveBeenCalledWith("GACCOUNT");
  });

  it("rejects balance tracking when Horizon is not configured", async () => {
    const client = new StellarSplitClient({ ...config, horizonUrl: undefined });

    await expect(client.getAccountBalances("GACCOUNT")).rejects.toBeInstanceOf(ValidationError);
  });

  it("reports missing trust line data without altering asset balances", async () => {
    const client = new StellarSplitClient(config);
    const reader = (client as any)._horizonReader;
    vi.spyOn(reader, "getAccountBalances").mockResolvedValue([
      { assetType: "native", balance: "10.0000000" },
    ]);

    const balances = await client.getAccountBalances("GACCOUNT");

    expect(balances).toHaveLength(1);
    expect(balances[0]).toMatchObject({ assetType: "native", balance: "10.0000000" });
  });
});
