import { describe, expect, it } from "vitest";
import {
  AccountPermissionManager,
  PermissionDeniedError,
} from "../account/accountPermissions.js";

describe("account permissions", () => {
  it("grants and verifies a permission", () => {
    const manager = new AccountPermissionManager();
    manager.grant({ accountId: "GOWNER", permission: "invoice:create" });
    expect(manager.has("GOWNER", "invoice:create")).toBe(true);
    expect(manager.verify("GOWNER", "invoice:create")).toMatchObject({
      allowed: true,
      reason: "granted",
    });
  });

  it("denies by default for unknown accounts and permissions", () => {
    const manager = new AccountPermissionManager();
    expect(manager.has("GOTHER", "invoice:create")).toBe(false);
    manager.grant({ accountId: "GOWNER", permission: "invoice:create" });
    expect(manager.verify("GOWNER", "invoice:delete")).toMatchObject({
      allowed: false,
      reason: "not_granted",
    });
  });

  it("revokes a permission and reports whether a grant existed", () => {
    const manager = new AccountPermissionManager();
    manager.grant({ accountId: "GOWNER", permission: "invoice:create" });
    expect(manager.revoke("GOWNER", "invoice:create")).toBe(true);
    expect(manager.has("GOWNER", "invoice:create")).toBe(false);
    expect(manager.revoke("GOWNER", "invoice:create")).toBe(false);
  });

  it("supports wildcard and prefix grants", () => {
    const manager = new AccountPermissionManager();
    manager.grant({ accountId: "GADMIN", permission: "*" });
    manager.grant({ accountId: "GCLERK", permission: "invoice:*" });
    expect(manager.has("GADMIN", "payment:settle")).toBe(true);
    expect(manager.has("GCLERK", "invoice:create")).toBe(true);
    expect(manager.has("GCLERK", "payment:settle")).toBe(false);
  });

  it("treats expired grants as not allowed", () => {
    let now = 1_000;
    const manager = new AccountPermissionManager({ now: () => now });
    manager.grant({
      accountId: "GOWNER",
      permission: "invoice:create",
      expiresAt: 2_000,
    });
    expect(manager.has("GOWNER", "invoice:create")).toBe(true);
    now = 2_000;
    expect(manager.verify("GOWNER", "invoice:create")).toMatchObject({
      allowed: false,
      reason: "expired",
    });
  });

  it("enforces permissions and throws PermissionDeniedError", () => {
    const manager = new AccountPermissionManager();
    manager.grant({ accountId: "GOWNER", permission: "invoice:create" });
    expect(() => manager.enforce("GOWNER", "invoice:create")).not.toThrow();
    expect(() => manager.enforce("GOWNER", "invoice:delete")).toThrow(
      PermissionDeniedError,
    );
    expect(() =>
      manager.enforceAll("GOWNER", ["invoice:create", "invoice:delete"]),
    ).toThrow(PermissionDeniedError);
  });

  it("lists active grants and revokes all permissions for an account", () => {
    let now = 1_000;
    const manager = new AccountPermissionManager({ now: () => now });
    manager.grant({ accountId: "GOWNER", permission: "invoice:create" });
    manager.grant({
      accountId: "GOWNER",
      permission: "invoice:delete",
      expiresAt: 500,
    });
    expect(manager.list("GOWNER").map((g) => g.permission)).toEqual([
      "invoice:create",
    ]);
    expect(manager.revokeAll("GOWNER")).toBe(2);
    expect(manager.list("GOWNER")).toEqual([]);
  });
});
