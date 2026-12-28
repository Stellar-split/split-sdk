import { beforeEach, describe, expect, it, vi } from "vitest";
import { Horizon } from "@stellar/stellar-sdk";
import { SequenceCache, isSequenceTooOld } from "../sequenceCache.js";

describe("SequenceCache account sequence management", () => {
  const accountId = "GACCOUNT";
  let loadAccount: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    loadAccount = vi.spyOn(Horizon.Server.prototype, "loadAccount");
  });

  it("fetches the chain sequence once and returns locally incremented sequences", async () => {
    loadAccount.mockResolvedValue({ sequenceNumber: () => "41" } as any);
    const cache = new SequenceCache("https://horizon-testnet.stellar.org");

    expect(await cache.getSequence(accountId)).toBe(42n);
    expect(await cache.getSequence(accountId)).toBe(43n);
    expect(cache.peekSequence(accountId)).toBe(44n);
    expect(loadAccount).toHaveBeenCalledTimes(1);
  });

  it("keeps independent sequence state for separate accounts", async () => {
    loadAccount.mockImplementation(async (id: string) => ({ sequenceNumber: () => id === "GONE" ? "7" : "90" }) as any);
    const cache = new SequenceCache("https://horizon-testnet.stellar.org");

    expect(await cache.getSequence("GONE")).toBe(8n);
    expect(await cache.getSequence("GTWO")).toBe(91n);
    expect(await cache.getSequence("GONE")).toBe(9n);
    expect(loadAccount).toHaveBeenCalledTimes(2);
  });

  it("refreshes the base after an explicit sequence conflict", async () => {
    loadAccount.mockResolvedValueOnce({ sequenceNumber: () => "10" } as any)
      .mockResolvedValueOnce({ sequenceNumber: () => "15" } as any);
    const cache = new SequenceCache("https://horizon-testnet.stellar.org");

    const issued = await cache.getSequence(accountId);
    expect(await cache.handleSequenceConflict(accountId, issued)).toBe(true);
    expect(cache.peekSequence(accountId)).toBe(16n);
    expect(await cache.getSequence(accountId)).toBe(16n);
    expect(loadAccount).toHaveBeenCalledTimes(2);
  });

  it("wraps Horizon failures and recognizes stale sequence errors", async () => {
    loadAccount.mockRejectedValue(new Error("account unavailable"));
    const cache = new SequenceCache("https://horizon-testnet.stellar.org");

    await expect(cache.getSequence(accountId)).rejects.toThrow(/Failed to fetch sequence/);
    expect(isSequenceTooOld(new Error("tx_bad_seq"))).toBe(true);
    expect(isSequenceTooOld("SEQUENCE_NUMBER_TOO_OLD")).toBe(true);
    expect(isSequenceTooOld(new Error("timeout"))).toBe(false);
  });

  it("clears cached accounts but keeps cumulative nonce counters", async () => {
    loadAccount.mockResolvedValue({ sequenceNumber: () => "5" } as any);
    const cache = new SequenceCache("https://horizon-testnet.stellar.org");
    await cache.getSequence(accountId);
    expect(cache.size).toBe(1);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.peekSequence(accountId)).toBeUndefined();
    expect(cache.getNonceStats(accountId).pending).toBe(0);
  });
});
