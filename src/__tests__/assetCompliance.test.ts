import { describe, expect, it, vi } from "vitest";
import { ComplianceFramework, builtInRules } from "../complianceFramework.js";
import type { Invoice } from "../types.js";

function invoice(id = "1", recipients = [{ address: "GABC", amount: 10n }]): Invoice {
  return {
    id,
    creator: "GCREATOR",
    recipients,
    token: "CUSDC",
    deadline: Math.floor(Date.now() / 1000) + 86_400,
    funded: 0n,
    status: "Pending",
    payments: [],
  };
}

describe("asset transfer compliance", () => {
  it("loads built-in compliance rules", () => {
    const framework = new ComplianceFramework();
    framework.loadBuiltInRules();
    expect(framework.getRules().map(({ id }) => id)).toEqual(
      builtInRules().map(({ id }) => id),
    );
  });

  it("passes an invoice satisfying the built-in transfer rules", () => {
    const framework = new ComplianceFramework();
    framework.loadBuiltInRules();
    const report = framework.runChecks([invoice()]);
    expect(report.passedCount).toBe(1);
    expect(report.failedCount).toBe(0);
  });

  it("reports an expired invoice deadline as a compliance violation", () => {
    const framework = new ComplianceFramework();
    framework.loadBuiltInRules();
    const result = framework.runChecks([{ ...invoice(), deadline: 1 }]).results[0]!;
    expect(result.passed).toBe(false);
    expect(result.violations.map(({ ruleId }) => ruleId)).toContain("deadline.valid");
  });

  it("reports a non-positive transfer amount", () => {
    const framework = new ComplianceFramework();
    framework.loadBuiltInRules();
    const result = framework.runChecks([invoice("2", [{ address: "GABC", amount: 0n }])]).results[0]!;
    expect(result.violations.map(({ ruleId }) => ruleId)).toContain("amount.positive");
  });

  it("supports custom KYC rules", () => {
    const framework = new ComplianceFramework();
    framework.registerRule({
      id: "kyc.verified",
      name: "KYC verification",
      description: "Recipient must be verified",
      check: (item) => item.creator === "GVERIFIED",
    });
    const result = framework.runChecks([invoice()]).results[0]!;
    expect(result.violations[0]?.ruleId).toBe("kyc.verified");
  });

  it("supports custom AML checks and records their violation details", () => {
    const framework = new ComplianceFramework();
    framework.registerRule({
      id: "aml.screening",
      name: "AML screening",
      description: "Recipient passed AML screening",
      check: () => "Recipient matched a blocked-party screening list",
    });
    expect(framework.runChecks([invoice()]).results[0]?.violations[0]?.detail).toBe(
      "Recipient matched a blocked-party screening list",
    );
  });

  it("notifies listeners and exports compliance reports", () => {
    const framework = new ComplianceFramework();
    framework.registerRule({
      id: "asset.allowed",
      name: "Allowed asset",
      description: "Asset is allowed",
      check: () => false,
    });
    const callback = vi.fn();
    framework.onViolation(callback);
    const report = framework.runChecks([invoice()]);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(framework.getReport()).toEqual(report);
    expect(framework.exportReport("csv")).toContain("invoiceId,passed");
  });
});
