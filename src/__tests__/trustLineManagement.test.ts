import { describe, expect, it, vi } from "vitest";
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { checkSingleTrustline, checkTrustlines, checkTrustlinesBatch } from "../trustlineChecker.js";
import { validateAssetAmount } from "../stellarAssetValidation.js";

const accountId = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const otherIssuer = Keypair.random().publicKey();

describe("trustline management", () => {
  it("recognizes a matching issued asset trustline", async () => {
    const server = { loadAccount: vi.fn(async () => ({ balances: [
      { asset_type: "credit_alphanum4", asset_code: "USD", asset_issuer: issuer },
    ] })) };
    await expect(checkSingleTrustline(server as never, accountId, issuer)).resolves.toMatchObject({
      address: accountId, hasTrustline: true, assetCode: "USD", assetIssuer: issuer,
    });
  });

  it("reports absent trustlines and treats native XLM as ready", async () => {
    const server = { loadAccount: vi.fn(async () => ({ balances: [] })) };
    expect((await checkSingleTrustline(server as never, accountId, issuer)).hasTrustline).toBe(false);
    expect((await checkSingleTrustline(server as never, accountId, "native")).hasTrustline).toBe(true);
  });

  it("reports all recipients and identifies those missing trustlines", async () => {
    const second = Keypair.random().publicKey();
    const server = { loadAccount: vi.fn(async (id: string) => ({ balances: id === accountId
      ? [{ asset_type: "credit_alphanum4", asset_code: "USD", asset_issuer: issuer }]
      : [] })) };
    const result = await checkTrustlines(server as never, [accountId, second], issuer);
    expect(result.allReady).toBe(false);
    expect(result.entries.map((entry) => entry.hasTrustline)).toEqual([true, false]);
  });

  it("checks multiple assets with one account lookup", async () => {
    const server = { loadAccount: vi.fn(async () => ({ balances: [
      { asset_type: "credit_alphanum4", asset_code: "USD", asset_issuer: issuer },
    ] })) };
    const result = await checkTrustlinesBatch(server as never, accountId, [new Asset("USD", issuer), new Asset("EUR", otherIssuer), Asset.native()]);
    expect([...result.values()]).toEqual([true, false, true]);
    expect(server.loadAccount).toHaveBeenCalledTimes(1);
  });

  it("enforces asset trustline limits and rejects invalid limit amounts", () => {
    expect(validateAssetAmount("9.5", "10")).toEqual([]);
    expect(validateAssetAmount("10.1", "10")[0]).toMatch(/exceeds the asset limit/);
    expect(validateAssetAmount("1", "invalid")[0]).toMatch(/not a valid Stellar amount/);
  });
});
