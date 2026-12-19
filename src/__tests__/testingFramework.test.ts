import { describe, expect, it } from "vitest";
import { createMockInvoice, createMockPayment, createMockRecipient } from "../testing/factories.js";
import { createMockSdk } from "../testing/mockFactory.js";

describe("testing fixtures and mock factories (#1438)", () => {
  it("creates valid defaults and applies invoice overrides", () => {
    const invoice = createMockInvoice({ id: "fixture-1", funded: 42n });

    expect(invoice.id).toBe("fixture-1");
    expect(invoice.funded).toBe(42n);
    expect(invoice.recipients).toEqual([createMockRecipient()]);
    expect(invoice.payments).toEqual([createMockPayment()]);
  });

  it("allows recipient and payment fixture overrides", () => {
    expect(createMockRecipient({ amount: 5n }).amount).toBe(5n);
    expect(createMockPayment({ amount: 7n }).amount).toBe(7n);
  });

  it("provides an isolated SDK mock with overridable methods", async () => {
    const first = createMockSdk();
    const second = createMockSdk({ healthCheck: async () => ({ rpcReachable: false, latencyMs: 0, network: "testnet", contractDeployed: false }) });

    expect(await first.healthCheck()).toMatchObject({ rpcReachable: true });
    expect(await second.healthCheck()).toMatchObject({ rpcReachable: false });
    expect(first.createInvoice).not.toBe(second.createInvoice);
  });
});
