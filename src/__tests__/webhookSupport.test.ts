import { describe, expect, it, vi } from "vitest";
import { WebhookClient, WebhookPayloadMalformedError, WebhookTimestampError, WebhookVerificationError } from "../webhookClient.js";

const secret = "test-webhook-secret";
const body = JSON.stringify({ id: "evt-1", event: "invoice.paid", invoiceId: "inv-1", data: { amount: 12 } });

function signed(client: WebhookClient, value = body) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = client.computeSignature(value, timestamp).signature;
  return { "x-stellar-split-signature": signature, "x-stellar-split-timestamp": String(timestamp) };
}

describe("WebhookClient", () => {
  it("requires a non-empty signing secret", () => {
    expect(() => new WebhookClient({ secret: "" })).toThrow(TypeError);
  });

  it("verifies a signed webhook payload", () => {
    const client = new WebhookClient({ secret });
    const headers = signed(client);
    expect(client.verify(body, headers["x-stellar-split-signature"], headers["x-stellar-split-timestamp"]).valid).toBe(true);
  });

  it("rejects a payload whose body was changed after signing", () => {
    const client = new WebhookClient({ secret });
    const headers = signed(client);
    expect(client.verify(`${body} `, headers["x-stellar-split-signature"], headers["x-stellar-split-timestamp"]).valid).toBe(false);
  });

  it("dispatches a verified event to its registered handler", async () => {
    const client = new WebhookClient({ secret });
    const handler = vi.fn();
    client.on("invoice.paid", handler);
    const result = await client.process(body, signed(client));
    expect(result).toMatchObject({ success: true, handlersExecuted: 1, event: { event: "invoice.paid", invoiceId: "inv-1" } });
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ data: { amount: 12 } }));
  });

  it("notifies wildcard subscribers alongside event-specific handlers", async () => {
    const client = new WebhookClient({ secret });
    const specific = vi.fn();
    const wildcard = vi.fn();
    client.on("invoice.paid", specific).on("*", wildcard);
    const result = await client.process(body, signed(client));
    expect(result.handlersExecuted).toBe(2);
    expect(specific).toHaveBeenCalledTimes(1);
    expect(wildcard).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid signatures and reports the failure", async () => {
    const client = new WebhookClient({ secret });
    await expect(client.process(body, { ...signed(client), "x-stellar-split-signature": "bad" })).rejects.toBeInstanceOf(WebhookVerificationError);
    expect(client.getStats()).toMatchObject({ received: 1, failed: 1, processed: 0 });
  });

  it("retries a transient handler failure and succeeds on the next attempt", async () => {
    const client = new WebhookClient({ secret, retry: { maxAttempts: 2, baseDelayMs: 0, jitter: false } });
    const handler = vi.fn().mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValueOnce(undefined);
    client.on("invoice.paid", handler);
    const result = await client.process(body, signed(client));
    expect(result).toMatchObject({ success: true, retries: 1 });
    expect(handler).toHaveBeenCalledTimes(2);
    expect(client.getStats()).toMatchObject({ retried: 1, retrySucceeded: 1 });
  });
});
