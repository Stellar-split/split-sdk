import { describe, expect, it, vi } from "vitest";
import { EnterpriseAuthProvider } from "../enterpriseAuth.js";

describe("EnterpriseAuthProvider", () => {
  it("authenticates API key credentials", async () => {
    const auth = new EnterpriseAuthProvider();
    const token = await auth.authenticate({ type: "api-key", value: "key-123" });
    expect(token.token).toBe("key-123");
    expect(token.expiresAt).toBe(0);
  });

  it("rejects empty credentials", async () => {
    const auth = new EnterpriseAuthProvider();
    await expect(auth.authenticate({ type: "api-key", value: " " })).rejects.toThrow("non-empty");
  });

  it("reports successful authentication and stores the token", async () => {
    const auth = new EnterpriseAuthProvider();
    const onSuccess = vi.fn();
    auth.on("auth:success", onSuccess);
    const token = await auth.authenticate({ type: "api-key", value: "key" });
    expect(auth.getToken()).toEqual(token);
    expect(auth.isAuthenticated()).toBe(true);
    expect(onSuccess).toHaveBeenCalledWith({ token });
  });

  it("emits failures when the resolver rejects", async () => {
    const error = new Error("denied");
    const auth = new EnterpriseAuthProvider({ tokenResolver: async () => { throw error; } });
    const onFailure = vi.fn();
    auth.on("auth:failure", onFailure);
    await expect(auth.authenticate({ type: "jwt", value: "bad" })).rejects.toThrow("denied");
    expect(onFailure).toHaveBeenCalledWith(expect.objectContaining({ error }));
  });

  it("parses JWT expiry and scopes", async () => {
    const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, scope: "read write" })).toString("base64url");
    const token = await new EnterpriseAuthProvider().authenticate({ type: "jwt", value: `a.${payload}.c` });
    expect(token.scopes).toEqual(["read", "write"]);
    expect(token.expiresAt).toBeGreaterThan(Date.now());
  });

  it("refreshes the most recent credentials", async () => {
    const resolver = vi.fn().mockResolvedValueOnce({ token: "one", expiresAt: 0, type: "api-key", scopes: [] }).mockResolvedValueOnce({ token: "two", expiresAt: 0, type: "api-key", scopes: [] });
    const auth = new EnterpriseAuthProvider({ tokenResolver: resolver });
    await auth.authenticate({ type: "api-key", value: "key" });
    const previousToken = auth.getToken();
    const onRefresh = vi.fn();
    auth.on("auth:refresh", onRefresh);
    expect((await auth.refresh()).token).toBe("two");
    expect(onRefresh).toHaveBeenCalledWith({ token: auth.getToken(), previousToken });
  });

  it("revokes the active token", async () => {
    const auth = new EnterpriseAuthProvider();
    await auth.authenticate({ type: "api-key", value: "key" });
    const onRevoked = vi.fn();
    auth.on("auth:revoked", onRevoked);
    auth.revoke();
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getToken()).toBeNull();
    expect(onRevoked).toHaveBeenCalledOnce();
  });
});
