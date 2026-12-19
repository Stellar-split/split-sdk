import { describe, expect, it } from "vitest";
import { all, any, rule, ValidationRunner, validators } from "../validationFramework.js";

describe("operation validation framework", () => {
  it("accepts values that satisfy every registered constraint", () => {
    const runner = new ValidationRunner<string>().add(
      validators.required<string>(),
      validators.minLength(3),
      validators.maxLength(12),
      validators.pattern(/^[A-Z][A-Z0-9]*$/),
    );

    expect(runner.validate("PAYMENT1")).toEqual({ valid: true, issues: [] });
  });

  it("reports every failed constraint with its rule and message", () => {
    const runner = new ValidationRunner<string>().add(
      validators.minLength(4),
      validators.pattern(/^G/),
    );

    expect(runner.validate("ab")).toEqual({
      valid: false,
      issues: [
        { rule: "minLength", message: "must be at least 4 characters" },
        { rule: "pattern", message: "must match /^G/" },
      ],
    });
  });

  it("checks numeric bounds inclusively and rejects out of range values", () => {
    const amount = validators.range(1, 100);
    expect(amount.check(1)).toBe(true);
    expect(amount.check(100)).toBe(true);
    expect(amount.check(0)).toContain("between 1 and 100");
    expect(amount.check(101)).toContain("between 1 and 100");
  });

  it("supports custom validators and all/any constraint composition", () => {
    const even = rule<number>("even", (value) => value % 2 === 0 || "must be even");
    const positive = rule<number>("positive", (value) => value > 0 || "must be positive");

    expect(all(even, positive).check(4)).toBe(true);
    expect(all(even, positive).check(-2)).toContain("must be positive");
    expect(any(even, validators.range(10, 20)).check(11)).toBe(true);
    expect(any(even, validators.range(10, 20)).check(3)).toContain("no alternative");
  });

  it("tracks validation runs and failures by rule", () => {
    const runner = new ValidationRunner<number>().add(validators.range(1, 5));
    runner.validate(3);
    runner.validate(8);

    expect(runner.getStats()).toEqual({ runs: 2, failures: 1, byRule: { range: 1 } });
  });

  it("keeps a valid result issue-free after earlier failures", () => {
    const runner = new ValidationRunner<string>().add(validators.required<string>());
    expect(runner.validate("").valid).toBe(false);
    expect(runner.validate("valid")).toEqual({ valid: true, issues: [] });
  });
});
