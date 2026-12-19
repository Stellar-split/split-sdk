import { describe, expect, it, vi } from "vitest";
import { EnterpriseAuthProvider } from "../enterpriseAuth.js";

describe("OAuth 2.0 authentication support", () => {
  it("authenticates with an OAuth2 access token", async () => {
    const provider = new EnterpriseAuthProvider();
    await expect(provider.authenticate({ type: "oauth2", value: "access-token" })).resolves.toMatchObject({ token: "access-token", type: "oauth2" });
  });
  it("exchanges credentials through the configured token resolver", async () => {
    const tokenResolver = vi.fn().mockResolvedValue({ token: "exchanged", expiresAt: Date.now() + 60_000, type: "oauth2", scopes: [] });
    const provider = new EnterpriseAuthProvider({ tokenResolver });
    await provider.authenticate({ type: "oauth2", value: "authorization-code", metadata: { grantType: "authorization_code" } });
    expect(tokenResolver).toHaveBeenCalledWith(expect.objectContaining({ value: "authorization-code" }));
  });
  it("parses granted scopes from a space-delimited scope string", async () => {
    const provider = new EnterpriseAuthProvider();
    await expect(provider.authenticate({ type: "oauth2", value: "token", metadata: { scopes: "payments:read invoices:write" } })).resolves.toMatchObject({ scopes: ["payments:read", "invoices:write"] });
  });
  it("uses the advertised expiry when resolving OAuth tokens", async () => {
    const before = Date.now();
    const token = await new EnterpriseAuthProvider().authenticate({ type: "oauth2", value: "token", metadata: { expiresIn: 120 } });
    expect(token.expiresAt).toBeGreaterThanOrEqual(before + 120_000);
  });
  it("refreshes OAuth credentials and replaces the active token", async () => {
    const tokenResolver = vi.fn()
      .mockResolvedValueOnce({ token: "first", expiresAt: Date.now() + 60_000, type: "oauth2", scopes: ["read"] })
      .mockResolvedValueOnce({ token: "second", expiresAt: Date.now() + 120_000, type: "oauth2", scopes: ["read"] });
    const provider = new EnterpriseAuthProvider({ tokenResolver });
    await provider.authenticate({ type: "oauth2", value: "refreshable" });
    await expect(provider.refresh()).resolves.toMatchObject({ token: "second" });
    expect(provider.getToken()).toMatchObject({ token: "second" });
  });
  it("revokes the current OAuth token", async () => {
    const provider = new EnterpriseAuthProvider();
    await provider.authenticate({ type: "oauth2", value: "token" });
    provider.revoke();
    expect(provider.isAuthenticated()).toBe(false);
    expect(provider.getToken()).toBeNull();
  });
});
