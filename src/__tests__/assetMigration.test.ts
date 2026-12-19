import { afterEach, describe, expect, it, vi } from "vitest";
import { clearUpgradeMigrations, makeMigrationCallback, registerUpgradeMigration } from "../upgradeMigrationRunner";

describe("asset migration and upgrades", () => {
  afterEach(() => clearUpgradeMigrations());
  it("migrates asset entries and replaces the old version", () => {
    registerUpgradeMigration("asset-v1", "asset-v2", (entries) => new Map([...entries].map(([id, asset]) => [id, { ...asset, version: 2 }])));
    const entries = new Map([["USD", { code: "USD", version: 1 }]]);
    const replace = vi.fn();
    makeMigrationCallback({ clear: vi.fn() } as any, () => entries, replace)({ previousHash: "asset-v1", newHash: "asset-v2" } as any);
    expect(replace).toHaveBeenCalledWith(new Map([["USD", { code: "USD", version: 2 }]]));
  });
});
