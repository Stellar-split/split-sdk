import { afterEach, describe, expect, it, vi } from "vitest";
import { NotificationCenter } from "../notificationCenter";
import type { Invoice } from "../types";

describe("account event notifications", () => {
  afterEach(() => vi.useRealTimers());

  it("detects account invoice payments and dispatches the payment", async () => {
    vi.useFakeTimers();
    const invoice = { funded: 0n, payments: [], status: "Pending", deadline: 2_000_000_000 } as unknown as Invoice;
    const fetchInvoice = vi.fn(async () => invoice);
    const center = new NotificationCenter(fetchInvoice);
    const listener = vi.fn();
    center.on("payment", listener);
    center.watch("invoice-1", 100);
    await vi.advanceTimersByTimeAsync(100);
    invoice.funded = 5n;
    invoice.payments = [{ amount: 5n } as never];
    await vi.advanceTimersByTimeAsync(100);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith("invoice-1", invoice.payments[0]);
    center.unwatch("invoice-1");
  });

  it("deduplicates the same listener and supports independent event subscriptions", () => {
    const center = new NotificationCenter(async () => { throw new Error("unused"); });
    const callback = vi.fn();
    center.on("released", callback);
    center.on("released", callback);
    expect(center.getSubscriberCount("released")).toBe(1);
    expect(center.getSubscriberCount("expired")).toBe(0);
  });

  it("dispatches terminal and expiry events for the matching invoice", async () => {
    vi.useFakeTimers();
    const invoice = { funded: 0n, payments: [], status: "Released", deadline: 2_000_000_000 } as unknown as Invoice;
    const center = new NotificationCenter(async () => invoice);
    const released = vi.fn();
    center.on("released", released);
    center.watch("invoice-2", 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(released).toHaveBeenCalledWith("invoice-2");
    center.unwatch("invoice-2");
  });

  it("ignores fetch errors and can stop watching an invoice", async () => {
    vi.useFakeTimers();
    const center = new NotificationCenter(async () => { throw new Error("offline"); });
    const listener = vi.fn();
    center.on("payment", listener);
    center.watch("invoice-3", 100);
    await vi.advanceTimersByTimeAsync(100);
    center.unwatch("invoice-3");
    await vi.advanceTimersByTimeAsync(500);
    expect(listener).not.toHaveBeenCalled();
  });
});
