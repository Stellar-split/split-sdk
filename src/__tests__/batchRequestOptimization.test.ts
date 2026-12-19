import { describe, expect, it, vi } from "vitest";
import { BatchedRpcClient } from "../requestBatcher.js";
import type { BatchFetchers } from "../requestBatcher.js";

function fetchers(): BatchFetchers {
  return {
    fetchInvoice: vi.fn(async (id) => ({ id } as never)),
    fetchPaymentHistory: vi.fn(async () => []),
    fetchInvoiceExt: vi.fn(async () => ({ parentInvoiceId: null, cloneDepth: 0 })),
  };
}

describe("BatchedRpcClient", () => {
  it("dispatches an invoice request and returns its result", async () => {
    const fetch = fetchers();
    const client = new BatchedRpcClient(fetch, 0);
    await expect(client.getInvoice("inv-1")).resolves.toMatchObject({ id: "inv-1" });
    expect(fetch.fetchInvoice).toHaveBeenCalledWith("inv-1");
  });

  it("groups mixed request types in the same collection window", async () => {
    const fetch = fetchers();
    const client = new BatchedRpcClient(fetch, 0);
    const invoice = client.getInvoice("inv-1");
    const history = client.getPaymentHistory("inv-2");
    const extension = client.getInvoiceExt("inv-3");
    await Promise.all([invoice, history, extension]);
    expect(fetch.fetchInvoice).toHaveBeenCalledTimes(1);
    expect(fetch.fetchPaymentHistory).toHaveBeenCalledTimes(1);
    expect(fetch.fetchInvoiceExt).toHaveBeenCalledTimes(1);
  });

  it("resolves each queued call with its own result", async () => {
    const fetch = fetchers();
    const client = new BatchedRpcClient(fetch, 0);
    const results = await Promise.all([client.getInvoice("a"), client.getInvoice("b")]);
    expect(results.map((result) => result.id)).toEqual(["a", "b"]);
  });

  it("splits work at the configured maximum batch size", async () => {
    const fetch = fetchers();
    const client = new BatchedRpcClient(fetch, 0, 2);
    await Promise.all([client.getInvoice("a"), client.getInvoice("b"), client.getInvoice("c")]);
    expect(fetch.fetchInvoice).toHaveBeenCalledTimes(3);
  });

  it("rejects a request when its fetcher fails", async () => {
    const fetch = fetchers();
    vi.mocked(fetch.fetchInvoice).mockRejectedValueOnce(new Error("rpc failed"));
    const client = new BatchedRpcClient(fetch, 0);
    await expect(client.getInvoice("a")).rejects.toThrow("rpc failed");
  });

  it("rejects pending calls when cleared", async () => {
    const client = new BatchedRpcClient(fetchers(), 1000);
    const pending = client.getInvoice("a");
    client.clear();
    await expect(pending).rejects.toThrow("cleared");
    expect(client.pendingCount).toBe(0);
  });
});
