import { describe, it, expect } from "vitest";
import { ConfigManager, deepMerge } from "../configManager.js";
import { CsrfProtection, CsrfTokenManager } from "../csrf.js";

describe("ConfigManager", () => {
  it("deep merges", () => {
    expect(deepMerge({ a: { b: 1, c: 2 } }, { a: { b: 3 } })).toEqual({ a: { b: 3, c: 2 } });
  });

  it("loads, applies environments and tracks history", async () => {
    const m = new ConfigManager("prod");
    await m.load({ rpc: { url: "a", timeout: 1 } }, "base");
    await m.load(async () => ({ rpc: { timeout: 5 } }), "async");
    m.defineEnvironment("prod", { rpc: { url: "prod" } });
    expect(m.get()).toEqual({ rpc: { url: "prod", timeout: 5 } });
    m.setEnvironment("dev");
    expect(m.get()).toEqual({ rpc: { url: "a", timeout: 5 } });
    expect(m.getHistory().map((h) => h.source)).toEqual(["base", "async"]);
  });

  it("loads env vars", () => {
    const m = new ConfigManager();
    m.loadEnvVars("SPLIT_", { SPLIT_RPC_URL: "x", OTHER: "y" });
    expect(m.get()).toEqual({ rpcUrl: "x" });
  });
});

describe("CsrfProtection", () => {
  it("accepts its own signed tokens and rejects missing or forged ones", () => {
    const csrf = new CsrfProtection();
    const token = csrf.generateToken();
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(csrf.validateRequest({ headers: { "x-csrf-token": token } }).valid).toBe(true);
    expect(csrf.validateRequest({ headers: { "x-csrf-token": "bogus" } }).valid).toBe(false);
    expect(csrf.validateRequest({ headers: {} })).toEqual({ valid: false, reason: "missing_token" });
  });

  it("issues a different token on refresh", () => {
    const csrf = new CsrfProtection();
    const first = csrf.generateToken();
    expect(csrf.refreshToken(first)).not.toBe(first);
  });
});

describe("CsrfTokenManager", () => {
  it("rejects a token reused after consumption", () => {
    const csrf = new CsrfTokenManager();
    const token = csrf.issueToken("session");
    expect(csrf.validateToken("session", token, { consume: true })).toBe(true);
    expect(csrf.validateToken("session", token)).toBe(false);
  });

  it("invalidates the previous token on rotation", () => {
    const csrf = new CsrfTokenManager();
    const first = csrf.issueToken("session");
    const rotated = csrf.rotateToken("session");
    expect(csrf.validateToken("session", rotated)).toBe(true);
    expect(csrf.validateToken("session", first)).toBe(false);
  });
});
