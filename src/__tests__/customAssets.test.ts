import { describe, expect, it } from "vitest";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { validateStellarAsset, validateCustomToken } from "../stellarAssetValidation";

describe("custom asset creation inputs", () => {
  const issuer = Keypair.random().publicKey();
  const contractId = StrKey.encodeContract(Buffer.alloc(32, 9));

  it("accepts a valid issued asset with its issuer", () => {
    expect(validateStellarAsset({ code: "GEM", issuer })).toMatchObject({ valid: true, type: "credit_alphanum4", errors: [] });
  });

  it("requires an issuer for a non-native asset", () => {
    expect(validateStellarAsset({ code: "GEM" }).valid).toBe(false);
  });

  it("rejects malformed asset codes and issuer keys", () => {
    expect(validateStellarAsset({ code: "BAD-CODE", issuer }).valid).toBe(false);
    expect(validateStellarAsset({ code: "GEM", issuer: "not-an-issuer" }).valid).toBe(false);
  });

  it("supports custom contract assets and rejects non-contract addresses", () => {
    expect(validateCustomToken(contractId)).toBeNull();
    expect(validateCustomToken(issuer)).toMatch(/contract address/);
    expect(validateStellarAsset({ contractId, code: "MYTOKEN" }).type).toBe("contract");
  });

  it("accepts native XLM without issuer configuration", () => {
    expect(validateStellarAsset({ code: "XLM" })).toMatchObject({ valid: true, type: "native" });
  });
});
