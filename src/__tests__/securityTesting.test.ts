import { describe, expect, it } from "vitest";
import { InputSanitizer, SanitizationTracker } from "../security/InputSanitizer.js";
import { RateLimiter } from "../security/RateLimiter.js";
import { RateLimitError } from "../errors.js";

describe("security testing (Issue #1444)", () => {
  it("strips control characters and records the sanitization", () => {
    const tracker = new SanitizationTracker();
    const sanitizer = new InputSanitizer(undefined, tracker);

    expect(sanitizer.sanitizeString("in\u0000voice\nname", "invoice.name")).toBe(
      "invoice name",
    );
    expect(tracker.getEntries()).toMatchObject([
      { context: "invoice.name", stripped: true, truncated: false },
    ]);
  });

  it("sanitizes nested payload strings without changing binary or numeric data", () => {
    const sanitizer = new InputSanitizer({ maxStringLength: 8 });
    const payload = {
      memo: "123456789",
      operations: [{ destination: "G\u0000ABC", amount: 25 }],
      signature: new Uint8Array([1, 2]),
    };

    const sanitized = sanitizer.sanitizeTransaction(payload, "transaction");

    expect(sanitized.memo).toBe("12345678");
    expect(sanitized.operations[0]?.destination).toBe("GABC");
    expect(sanitized.operations[0]?.amount).toBe(25);
    expect(sanitized.signature).toBe(payload.signature);
  });

  it("rejects calls above a user's configured rate limit and records the denial", () => {
    const limiter = new RateLimiter({ maxRequests: 1, windowMs: 60_000 });
    limiter.consume("user-1", "getInvoice");

    expect(() => limiter.consume("user-1", "getInvoice")).toThrow(RateLimitError);
    expect(limiter.getEvents().map((event) => event.allowed)).toEqual([true, false]);
    expect(() => limiter.consume("user-2", "getInvoice")).not.toThrow();
  });
});
