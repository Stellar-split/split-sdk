import { describe, expect, it, vi } from "vitest";
import { hasAnyRestrictiveFlag, inspectFlags } from "../accountFlagsInspector.js";

const { loadAccount } = vi.hoisted(() => ({ loadAccount: vi.fn() }));
vi.mock("@stellar/stellar-sdk", async () => {
  const actual = await vi.importActual<typeof import("@stellar/stellar-sdk")>("@stellar/stellar-sdk");
  return { ...actual, Horizon: { Server: vi.fn(() => ({ loadAccount })) } };
});

describe("account flags", () => {
  it("loads and exposes issuer authorization flags and operation compatibility", async () => {
    loadAccount.mockResolvedValue({ flags: { auth_required: true, auth_revocable: false, auth_immutable: true, auth_clawback_enabled: false } });
    const flags = await inspectFlags("GACCOUNT", "https://horizon.test");
    expect(flags).toMatchObject({ authRequired: true, authRevocable: false, authImmutable: true, authClawbackEnabled: false });
    expect(flags.isCompatibleWith("payment")).toBe(false);
    expect(flags.isCompatibleWith("manage_data")).toBe(true);
  });

  it("treats revocable and clawback flags as restrictive, but immutable alone as non-restrictive", () => {
    const flags = (overrides: Record<string, boolean>) => ({
      authRequired: false, authRevocable: false, authImmutable: false, authClawbackEnabled: false,
      isCompatibleWith: () => true, ...overrides,
    });
    expect(hasAnyRestrictiveFlag(flags({ authRevocable: true }))).toBe(true);
    expect(hasAnyRestrictiveFlag(flags({ authClawbackEnabled: true }))).toBe(true);
    expect(hasAnyRestrictiveFlag(flags({ authImmutable: true }))).toBe(false);
  });
});
