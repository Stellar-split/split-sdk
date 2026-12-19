import { describe, expect, it, vi } from "vitest";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { TrustlineAuthHandler } from "../trustlineAuthHandler.js";

const issuer = Keypair.random();
const recipient = Keypair.random().publicKey();
const asset = { code: "USD", issuer: issuer.publicKey() };

describe("asset authorization controls", () => {
  it("requests approval and emits a required event when issuer authorization is enabled", async () => {
    const server = {
      loadAccount: vi.fn(async () => ({ flags: { auth_required: true } })),
    } as never;
    const handler = new TrustlineAuthHandler(server, "Test SDF Network ; September 2015");
    const onRequired = vi.fn();
    handler.on("trustlineAuthRequired", onRequired);
    const result = await handler.checkAndRequest(recipient, asset);
    expect(result).toMatchObject({ recipientId: recipient, assetCode: "USD", authRequired: true, status: "required" });
    expect(onRequired).toHaveBeenCalledWith(result);
  });

  it("does not request approval when the issuer does not require authorization", async () => {
    const server = { loadAccount: vi.fn(async () => ({ flags: { auth_required: false } })) } as never;
    const handler = new TrustlineAuthHandler(server, "Test SDF Network ; September 2015");
    const onRequired = vi.fn();
    handler.on("trustlineAuthRequired", onRequired);
    await expect(handler.checkAndRequest(recipient, asset)).resolves.toMatchObject({
      authRequired: false, status: "not_required",
    });
    expect(onRequired).not.toHaveBeenCalled();
  });

  it("builds explicit authorization and revocation operations", () => {
    const authorized = Operation.setTrustLineFlags({ trustor: recipient, asset: new (requireAsset())(asset.code, asset.issuer), flags: { authorized: true } });
    const revoked = Operation.setTrustLineFlags({ trustor: recipient, asset: new (requireAsset())(asset.code, asset.issuer), flags: { authorized: false } });
    expect(authorized.body().switch().name).toMatch(/setTrustLineFlags/i);
    expect(revoked.body().switch().name).toMatch(/setTrustLineFlags/i);
  });

  it("notifies listeners when issuer approval is granted", async () => {
    const server = {
      root: vi.fn(async () => ({ current_protocol_version: 20 })),
      loadAccount: vi.fn(async () => ({ accountId: () => issuer.publicKey(), sequenceNumber: () => "1" })),
      submitTransaction: vi.fn(async () => ({ hash: "tx-hash" })),
    } as never;
    const handler = new TrustlineAuthHandler(server, "Test SDF Network ; September 2015");
    const onGranted = vi.fn();
    handler.on("trustlineAuthGranted", onGranted);
    const result = await handler.grantAuth(recipient, asset, issuer);
    expect(result).toMatchObject({ status: "granted", operationType: "setTrustLineFlags", txHash: "tx-hash" });
    expect(onGranted).toHaveBeenCalledWith(result);
  });
});

import { Asset } from "@stellar/stellar-sdk";
function requireAsset(): typeof Asset { return Asset; }
