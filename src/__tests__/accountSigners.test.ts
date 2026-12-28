import { describe, expect, it } from "vitest";
import { AccountSignerWeightCalculator } from "../accounts/AccountSignerWeightCalculator.js";

describe("account signer management", () => {
  it("loads signer weights and checks configured thresholds", async () => {
    const calculator = new AccountSignerWeightCalculator("https://horizon.example.test");
    const account = {
      signers: [
        { key: "GPRIMARY", weight: 2 },
        { key: "GSECONDARY", weight: 1 },
      ],
      thresholds: { low_threshold: 1, med_threshold: 2, high_threshold: 3 },
    };
    (calculator as any).server = { loadAccount: async () => account };

    await expect(calculator.calculateWeight("GACCOUNT", ["GPRIMARY"], "medium")).resolves.toMatchObject({
      totalWeight: 2,
      requiredThreshold: 2,
      sufficient: true,
      missingWeight: 0,
    });
    await expect(calculator.meetsThreshold("GACCOUNT", ["GSECONDARY"], "high")).resolves.toBe(false);
  });

  it("emits signer addition and removal events during account updates", () => {
    const calculator = new AccountSignerWeightCalculator("https://horizon.example.test");
    const events: unknown[] = [];
    calculator.onCustodyAccountEvent((event) => events.push(event));
    const account = {
      accountId: "GACCOUNT",
      signers: [{ key: "GOLD", weight: 2 }],
      thresholds: { low: 1, medium: 2, high: 3 },
    };

    const withAdded = calculator.addSigner(account, { key: "GNEW", weight: 1 });
    const withRemoved = calculator.removeSigner(withAdded, "GOLD");

    expect(withRemoved.signers).toEqual([{ key: "GNEW", weight: 1 }]);

    expect(events).toEqual([
      { accountId: "GACCOUNT", event: "signer:added", signer: { key: "GNEW", weight: 1 }, newValue: 1 },
      { accountId: "GACCOUNT", event: "signer:removed", signer: { key: "GOLD", weight: 2 }, previousValue: 2 },
    ]);
  });
});
