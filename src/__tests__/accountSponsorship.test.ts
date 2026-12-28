import { describe, expect, it, vi } from "vitest";
import { buildSponsoredOnboarding, MissingSponsorAccountError } from "../sponsorship.js";
import { Horizon, Keypair, Operation } from "@stellar/stellar-sdk";

describe("account sponsorship", () => {
  const sponsor = Keypair.random().publicKey();
  const account = Keypair.random().publicKey();
  const config = { rpcUrl: "https://rpc.test", networkPassphrase: "Test SDF Network ; September 2015", contractId: "CContract", sponsorAccount: sponsor };

  it("wraps sponsored operations in begin and end sponsorship operations", async () => {
    const transaction = await buildSponsoredOnboarding(sponsor, account, [Operation.createAccount({ destination: account, startingBalance: "1" })], config);
    expect(transaction.operations).toHaveLength(3);
    expect(transaction.operations[0]!.type).toBe("beginSponsoringFutureReserves");
    expect(transaction.operations[1]!.type).toBe("createAccount");
    expect(transaction.operations[2]!.type).toBe("endSponsoringFutureReserves");
  });

  it("requires the configured sponsor account", async () => {
    await expect(buildSponsoredOnboarding(sponsor, account, [], { ...config, sponsorAccount: undefined }))
      .rejects.toBeInstanceOf(MissingSponsorAccountError);
  });

  it("checks a sponsor's reserve before building when Horizon is configured", async () => {
    const loadAccount = vi.fn().mockResolvedValue({ balances: [{ asset_type: "native", balance: "1.0000000" }] });
    vi.spyOn(Horizon.Server.prototype, "loadAccount").mockImplementation(loadAccount);
    await expect(buildSponsoredOnboarding(sponsor, account, [Operation.createAccount({ destination: account, startingBalance: "1" })], {
      ...config, horizonUrl: "https://horizon.test",
    })).rejects.toMatchObject({ name: "InsufficientReserveError", availableStroops: 10_000_000n, requiredStroops: 15_000_000n });
  });
});
