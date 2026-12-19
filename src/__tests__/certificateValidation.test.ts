import { describe, expect, it, vi } from "vitest";
import { CertificatePinningError } from "../errors.js";
import { AnchorVerifier } from "../anchors/AnchorVerifier.js";

describe("anchor certificate validation", () => {
  const makeVerifier = (fingerprint: string) => {
    const verifier = new AnchorVerifier({
      pinnedCertFingerprints: { "anchor.example": "AA:BB" },
      _fetchCertFingerprint: vi.fn().mockResolvedValue(fingerprint),
    });
    const server = (verifier as unknown as { _server: { loadAccount: () => Promise<unknown> } })._server;
    vi.spyOn(server, "loadAccount").mockResolvedValue({ home_domain: "anchor.example" });
    vi.spyOn((verifier as unknown as { _parser: { fetch: () => Promise<unknown> } })._parser, "fetch")
      .mockResolvedValue({ WEB_AUTH_ENDPOINT: "https://anchor.example/auth", CURRENCIES: [] } as never);
    return verifier;
  };

  it("accepts a matching pinned certificate fingerprint", async () => {
    await expect(makeVerifier("aa:bb").verify("issuer", "USD")).resolves.toBeDefined();
  });
  it("rejects a certificate whose fingerprint does not match the pin", async () => {
    await expect(makeVerifier("CC:DD").verify("issuer", "USD")).rejects.toBeInstanceOf(CertificatePinningError);
  });
  it("loads the issuer domain before requesting its certificate", async () => {
    const verifier = makeVerifier("AA:BB");
    await verifier.verify("issuer", "USD");
    expect((verifier as unknown as { _fetchCertFingerprintFn: ReturnType<typeof vi.fn> })._fetchCertFingerprintFn).toHaveBeenCalledWith("anchor.example", 10_000);
  });
  it("skips fingerprint requests when no pin is configured", async () => {
    const verifier = new AnchorVerifier({ _fetchCertFingerprint: vi.fn() });
    vi.spyOn((verifier as unknown as { _server: { loadAccount: () => Promise<unknown> } })._server, "loadAccount").mockResolvedValue({ home_domain: "anchor.example" });
    vi.spyOn((verifier as unknown as { _parser: { fetch: () => Promise<unknown> } })._parser, "fetch").mockResolvedValue({ CURRENCIES: [] } as never);
    await verifier.verify("issuer", "USD");
    expect((verifier as unknown as { _fetchCertFingerprintFn: ReturnType<typeof vi.fn> })._fetchCertFingerprintFn).not.toHaveBeenCalled();
  });
  it("returns an unverified result when the issuer account cannot be loaded", async () => {
    const verifier = new AnchorVerifier();
    vi.spyOn((verifier as unknown as { _server: { loadAccount: () => Promise<unknown> } })._server, "loadAccount").mockRejectedValue(new Error("offline"));
    await expect(verifier.verify("issuer", "USD")).resolves.toMatchObject({ verified: false, issues: [expect.stringContaining("account_load_failed")] });
  });
  it("returns an unverified result when the issuer has no home domain", async () => {
    const verifier = new AnchorVerifier();
    vi.spyOn((verifier as unknown as { _server: { loadAccount: () => Promise<unknown> } })._server, "loadAccount").mockResolvedValue({});
    await expect(verifier.verify("issuer", "USD")).resolves.toMatchObject({ verified: false, issues: ["no_home_domain"] });
  });
  it("does not fetch trust metadata after a pin mismatch", async () => {
    const verifier = makeVerifier("wrong");
    await expect(verifier.verify("issuer", "USD")).rejects.toThrow(CertificatePinningError);
    await expect((verifier as unknown as { _parser: { fetch: ReturnType<typeof vi.fn> } })._parser.fetch).not.toHaveBeenCalled();
  });
});
