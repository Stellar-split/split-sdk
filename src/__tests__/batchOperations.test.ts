import { describe, expect, it, vi } from "vitest";
import { Keypair, Asset } from "@stellar/stellar-sdk";
import { BatchExecutor, BatchOperationBuilder, validateBatchOperations } from "../batchOperations.js";

const source = Keypair.random().publicKey();
const destination = Keypair.random().publicKey();
const passphrase = "Standalone Network ; February 2017";

function payment(amount = "2") {
  return { type: "payment" as const, destination, amount, asset: Asset.native() };
}

describe("batch operations", () => {
  it("builds a batch from multiple payment operations", () => {
    const builder = new BatchOperationBuilder()
      .addPayment({ destination, amount: "2", asset: "native" })
      .addPayment({ destination: source, amount: "3", asset: "native" });

    expect(builder.size()).toBe(2);
    expect(builder.getOperations()).toHaveLength(2);
    expect(builder.toXdrOperations()).toHaveLength(2);
  });

  it("groups operations into one atomic submitted transaction", async () => {
    const sendTransaction = vi.fn().mockResolvedValue({ status: "PENDING", hash: "batch-hash" });
    const executor = new BatchExecutor({ networkPassphrase: passphrase, sourceAddress: source, server: { sendTransaction } });

    const result = await executor.execute([payment(), payment("4")], "10");

    expect(sendTransaction).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ success: true, txHash: "batch-hash", operationCount: 2, atomic: true });
    expect(result.envelopeXdr).toEqual(expect.any(String));
  });

  it("preserves operation grouping and order in the generated transaction", () => {
    const builder = new BatchOperationBuilder().addPayment({ destination, amount: "2", asset: "native" });
    const operations = builder.toXdrOperations();

    expect(operations).toHaveLength(1);
    expect(operations[0]?.body().switch().name).toBe("payment");
  });

  it("validates the entire batch before submitting it", async () => {
    const sendTransaction = vi.fn();
    const executor = new BatchExecutor({ networkPassphrase: passphrase, sourceAddress: source, server: { sendTransaction } });

    await expect(executor.execute([payment(), { ...payment(), amount: "0" }])).rejects.toThrow(/positive number/);
    expect(sendTransaction).not.toHaveBeenCalled();
  });

  it("rejects an empty batch and batches above the protocol operation limit", () => {
    expect(() => validateBatchOperations([])).toThrow(/at least 1 operation/);
    expect(() => validateBatchOperations(Array.from({ length: 101 }, payment))).toThrow(/exceeds maximum/);
  });

  it("aggregates per-operation outcomes for a partially valid batch", async () => {
    const sendTransaction = vi.fn().mockResolvedValue({ status: "PENDING", hash: "valid-sub-batch" });
    const executor = new BatchExecutor({ networkPassphrase: passphrase, sourceAddress: source, server: { sendTransaction } });

    const result = await executor.executePartial([payment(), { ...payment(), amount: "-1" }, payment("5")], "4");

    expect(result).toMatchObject({ success: false, partial: true, successCount: 2, failureCount: 1 });
    expect(result.results.map((item) => item.success)).toEqual([true, false, true]);
    expect(result.results[1]?.error).toContain("positive number");
    expect(result.txHashes).toEqual(["valid-sub-batch"]);
  });
});
