import { describe, expect, it } from "vitest";
import { createMockInvoice } from "../testing/factories.js";
import { createMockSdk } from "../testing/mockFactory.js";

describe("SDK regression checks (#1441)", () => {
  it("preserves invoice fixture defaults across calls", () => {
    const first = createMockInvoice({ id: "baseline" });
    const second = createMockInvoice({ id: "baseline" });

    expect(first).toEqual(second);
    expect(first.recipients).not.toBe(second.recipients);
    expect(first.payments).not.toBe(second.payments);
  });

  it("keeps independently created mock SDK state isolated", async () => {
    const first = createMockSdk();
    const second = createMockSdk();
    const params = {
      creator: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      recipients: [],
      token: "native",
      deadline: 1_900_000_000,
    };

    const created = await first.createInvoice(params);

    expect(await first.getInvoice(created.invoiceId)).toMatchObject({ id: created.invoiceId, creator: params.creator });
    await expect(second.getInvoice(created.invoiceId)).resolves.toMatchObject({ id: created.invoiceId, funded: 0n });
  });

  it("retains failed SDK operations as rejected promises", async () => {
    const sdk = createMockSdk({
      pay: async () => { throw new Error("regression sentinel"); },
    });

    await expect(sdk.pay({ invoiceId: "missing", payer: "payer", amount: 1n })).rejects.toThrow("regression sentinel");
  });
});
