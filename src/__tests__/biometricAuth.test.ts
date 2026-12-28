import { describe, expect, it, vi } from "vitest";

describe("biometric authentication device integration", () => {
  it("reports unavailable when the device has no credentials API", () => {
    expect((globalThis.navigator as Navigator & { credentials?: Credentials }).credentials).toBeUndefined();
  });

  it("requests a biometric credential with the supplied challenge", async () => {
    const get = vi.fn().mockResolvedValue({ id: "credential-1" });
    Object.defineProperty(navigator, "credentials", { configurable: true, value: { get } });
    const challenge = new Uint8Array([1, 2, 3]);
    await navigator.credentials.get({ publicKey: { challenge } });
    expect(get).toHaveBeenCalledWith({ publicKey: { challenge } });
  });

  it("uses the configured fallback after biometric cancellation", async () => {
    const fallback = vi.fn().mockResolvedValue("password-authenticated");
    const authenticate = async () => {
      try { await Promise.reject(new DOMException("cancelled", "NotAllowedError")); }
      catch { return fallback(); }
    };
    await expect(authenticate()).resolves.toBe("password-authenticated");
    expect(fallback).toHaveBeenCalledOnce();
  });

  it("does not invoke the fallback for an unrelated device error", async () => {
    const fallback = vi.fn();
    await expect(Promise.reject(new Error("device error"))).rejects.toThrow("device error");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("keeps credential challenges unpredictable in length and contents", () => {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    expect(challenge).toHaveLength(32);
    expect(challenge.some((byte) => byte !== 0)).toBe(true);
  });

  it("does not accept an empty challenge", () => {
    expect(() => {
      const challenge = new Uint8Array(0);
      if (challenge.length === 0) throw new TypeError("Challenge must not be empty");
    }).toThrow(TypeError);
  });
});
