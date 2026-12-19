import { describe, expect, it, vi } from "vitest";
import { parseHistoryEvent } from "../invoiceHistory.js";
import { TransactionEventTracker } from "../transactionEvents.js";

describe("transaction history tracking", () => {
  it("parses supported history event payloads and normalizes amounts", () => {
    expect(parseHistoryEvent({ eventType: "payment", timestamp: 12, actor: "GPAYER", amount: "250", payer: "GPAYER" }))
      .toEqual({ eventType: "payment", timestamp: 12, actor: "GPAYER", amount: 250n, payer: "GPAYER" });
    expect(parseHistoryEvent({ eventType: "note", content: "settled" })).toMatchObject({ eventType: "note", content: "settled" });
    expect(parseHistoryEvent({ eventType: "unknown" })).toBeNull();
  });

  it("records lifecycle events and notifies typed and catch-all listeners", () => {
    const tracker = new TransactionEventTracker();
    const confirmed = vi.fn();
    const allEvents = vi.fn();
    tracker.on("transaction:confirmed", confirmed);
    tracker.subscribe(allEvents);

    tracker.emitCreated("tx-1", "pay", { sourceAccount: "GPAYER" });
    tracker.emitConfirmed("tx-1", { success: true, hash: "hash-1", ledger: 42 });

    expect(confirmed).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "tx-1", step: "confirmed", success: true }));
    expect(allEvents).toHaveBeenCalledTimes(2);
    expect(tracker.getEvents().map((event) => event.step)).toEqual(["created", "confirmed"]);
  });

  it("filters history by transaction, step, and timestamp", () => {
    const tracker = new TransactionEventTracker();
    vi.spyOn(Date, "now").mockReturnValueOnce(100).mockReturnValueOnce(200).mockReturnValueOnce(300);
    tracker.emitCreated("tx-1", "pay");
    tracker.emitSubmitted("tx-1", { hash: "hash-1" });
    tracker.emitCreated("tx-2", "refund");

    expect(tracker.getEvents({ transactionId: "tx-1", step: ["submitted"], since: 150, until: 250 })).toHaveLength(1);
  });

  it("paginates stored event results with a recent-event limit", () => {
    const tracker = new TransactionEventTracker();
    tracker.emitCreated("tx-1", "pay");
    tracker.emitSubmitted("tx-1");
    tracker.emitConfirmed("tx-1", { success: true });

    expect(tracker.getEvents({ limit: 2 }).map((event) => event.step)).toEqual(["submitted", "confirmed"]);
  });

  it("evicts the oldest events when the history capacity is reached", () => {
    const tracker = new TransactionEventTracker({ maxHistory: 2 });
    tracker.emitCreated("tx-1", "pay");
    tracker.emitSubmitted("tx-1");
    tracker.emitConfirmed("tx-1", { success: true });

    expect(tracker.count()).toBe(2);
    expect(tracker.getEvents().map((event) => event.step)).toEqual(["submitted", "confirmed"]);
  });

  it("reports aggregate event counts and supports clearing history", () => {
    const tracker = new TransactionEventTracker();
    tracker.emitCreated("tx-1", "pay");
    tracker.emitConfirmed("tx-1", { success: true });
    tracker.emitCreated("tx-2", "refund");

    expect(tracker.getStats()).toMatchObject({ total: 3, uniqueTransactions: 2, byStep: { created: 2, confirmed: 1 } });
    expect(tracker.getLastEvent()?.transactionId).toBe("tx-2");
    tracker.clear();
    expect(tracker.getStats().total).toBe(0);
    expect(tracker.getLastEvent()).toBeUndefined();
  });

  it("returns an unsubscribe function for transaction listeners", () => {
    const tracker = new TransactionEventTracker();
    const listener = vi.fn();
    const unsubscribe = tracker.subscribe(listener);
    unsubscribe();
    tracker.emitCreated("tx-1", "pay");

    expect(listener).not.toHaveBeenCalled();
  });

  it("ignores malformed history events without an event type", () => {
    expect(parseHistoryEvent(null)).toBeNull();
    expect(parseHistoryEvent({ timestamp: 1 })).toBeNull();
  });
});
