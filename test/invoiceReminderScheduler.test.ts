import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  InvoiceReminderScheduler,
  DEFAULT_GRACE_PERIOD_MS,
  scheduleReminder,
  cancelReminder,
  getPendingReminders,
  clearAllReminders,
} from "../src/invoiceReminderScheduler.js";
import * as sdkIndex from "../src/index.js";
import { loadReminderSchedules } from "../src/snapshot.js";
import type { ReminderEvent } from "../src/types.js";

const INVOICE_ID = "inv_123";
const NOW = 1_700_000_000_000;
const DUE_AT = NOW + 24 * 60 * 60 * 1000; // due in 24h

describe("InvoiceReminderScheduler", () => {
  let scheduler: InvoiceReminderScheduler | null = null;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    scheduler?.destroy();
    scheduler = null;
    vi.useRealTimers();
  });

  it("registers a reminder per offset and persists the schedule", async () => {
    scheduler = new InvoiceReminderScheduler(() => DUE_AT);

    const offsets = [60 * 60 * 1000, 10 * 60 * 1000];
    const created = await scheduler.schedule(INVOICE_ID, offsets);

    expect(created).toHaveLength(2);
    expect(created.map((r) => r.offsetMs).sort()).toEqual(offsets.slice().sort());
    for (const entry of created) {
      expect(entry.invoiceId).toBe(INVOICE_ID);
      expect(entry.dueAt).toBe(DUE_AT);
      expect(entry.fireAt).toBe(DUE_AT - entry.offsetMs);
      expect(entry.status).toBe("pending");
    }

    const persisted = loadReminderSchedules();
    expect(persisted).toHaveLength(2);
  });

  it("emits invoiceReminderDue with { invoiceId, offsetMs, dueAt } when a reminder fires", async () => {
    scheduler = new InvoiceReminderScheduler(() => DUE_AT);
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    const offsetMs = 60 * 60 * 1000; // 1h before due
    await scheduler.schedule(INVOICE_ID, [offsetMs]);

    // Not due yet.
    vi.advanceTimersByTime(DUE_AT - offsetMs - NOW - 1);
    expect(events).toHaveLength(0);

    // Reaches fire time.
    vi.advanceTimersByTime(1);
    expect(events).toEqual([{ invoiceId: INVOICE_ID, offsetMs, dueAt: DUE_AT }]);

    const persisted = loadReminderSchedules();
    expect(persisted[0]!.status).toBe("fired");
  });

  it("cancel() removes all pending reminders for an invoice and stops their timers", async () => {
    scheduler = new InvoiceReminderScheduler(() => DUE_AT);
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    await scheduler.schedule(INVOICE_ID, [60 * 60 * 1000, 30 * 60 * 1000]);
    scheduler.cancel(INVOICE_ID);

    expect(scheduler.list().every((s) => s.invoiceId !== INVOICE_ID || s.status === "cancelled")).toBe(true);

    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    expect(events).toHaveLength(0);

    const persisted = loadReminderSchedules();
    expect(persisted.every((s) => s.status === "cancelled")).toBe(true);
  });

  it("on startup, fires reminders that are past due but within the grace period", async () => {
    const fireAt = NOW - 5_000; // 5s ago, well within the 60s default grace period
    localStorage.setItem(
      "stellar_split_reminder_schedules",
      JSON.stringify([
        {
          id: "r1",
          invoiceId: INVOICE_ID,
          offsetMs: 60_000,
          dueAt: fireAt + 60_000,
          fireAt,
          status: "pending",
        },
      ]),
    );

    scheduler = new InvoiceReminderScheduler(() => DUE_AT);
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    // Recovery fire is deferred via setTimeout(0) so listeners can attach first.
    expect(events).toHaveLength(0);
    vi.advanceTimersByTime(0);

    expect(events).toEqual([{ invoiceId: INVOICE_ID, offsetMs: 60_000, dueAt: fireAt + 60_000 }]);
  });

  it("on startup, marks reminders past the grace period as expired without firing them", async () => {
    const fireAt = NOW - (DEFAULT_GRACE_PERIOD_MS + 5_000); // well outside the grace window
    localStorage.setItem(
      "stellar_split_reminder_schedules",
      JSON.stringify([
        {
          id: "r1",
          invoiceId: INVOICE_ID,
          offsetMs: 60_000,
          dueAt: fireAt + 60_000,
          fireAt,
          status: "pending",
        },
      ]),
    );

    scheduler = new InvoiceReminderScheduler(() => DUE_AT);
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    vi.advanceTimersByTime(0);

    expect(events).toHaveLength(0);
    expect(scheduler.list()[0]!.status).toBe("expired");
  });

  it("respects a custom gracePeriodMs", async () => {
    const fireAt = NOW - 10_000;
    localStorage.setItem(
      "stellar_split_reminder_schedules",
      JSON.stringify([
        { id: "r1", invoiceId: INVOICE_ID, offsetMs: 1000, dueAt: fireAt + 1000, fireAt, status: "pending" },
      ]),
    );

    scheduler = new InvoiceReminderScheduler(() => DUE_AT, { gracePeriodMs: 5_000 });
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    vi.advanceTimersByTime(0);

    expect(events).toHaveLength(0);
    expect(scheduler.list()[0]!.status).toBe("expired");
  });

  it("cancelReminder(id) cancels a single reminder without affecting others", async () => {
    scheduler = new InvoiceReminderScheduler(() => DUE_AT);
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    const [first, second] = await scheduler.schedule(INVOICE_ID, [
      60 * 60 * 1000,
      30 * 60 * 1000,
    ]);

    expect(scheduler.cancelReminder(first!.id)).toBe(true);
    expect(scheduler.cancelReminder(first!.id)).toBe(false);
    expect(scheduler.cancelReminder("nonexistent-id")).toBe(false);

    expect(scheduler.getPendingReminders()).toEqual([
      {
        reminderId: second!.id,
        invoiceId: INVOICE_ID,
        remindAt: second!.fireAt,
      },
    ]);

    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(events).toEqual([
      { invoiceId: INVOICE_ID, offsetMs: 30 * 60 * 1000, dueAt: DUE_AT },
    ]);
    expect(scheduler.cancelReminder(second!.id)).toBe(false);
    expect(scheduler.getPendingReminders()).toEqual([]);
  });

  it("clearAllReminders() stops timers and clears persisted schedules", async () => {
    scheduler = new InvoiceReminderScheduler(() => DUE_AT);
    const events: ReminderEvent[] = [];
    scheduler.on("invoiceReminderDue", (e) => events.push(e));

    await scheduler.schedule(INVOICE_ID, [60 * 60 * 1000, 30 * 60 * 1000]);
    scheduler.clearAllReminders();

    expect(scheduler.getPendingReminders()).toEqual([]);
    expect(loadReminderSchedules()).toEqual([]);

    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(events).toHaveLength(0);
  });
});

describe("standalone invoice reminder cancellation API", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    clearAllReminders();
  });

  afterEach(() => {
    clearAllReminders();
    vi.useRealTimers();
  });

  it("exports scheduleReminder, cancelReminder, getPendingReminders, and clearAllReminders from src/index.ts", () => {
    expect(sdkIndex.scheduleReminder).toBe(scheduleReminder);
    expect(sdkIndex.cancelReminder).toBe(cancelReminder);
    expect(sdkIndex.getPendingReminders).toBe(getPendingReminders);
    expect(sdkIndex.clearAllReminders).toBe(clearAllReminders);
    expect(sdkIndex.InvoiceReminderScheduler).toBe(InvoiceReminderScheduler);
  });

  it("scheduleReminder returns an opaque unique reminderId and fires at remindAt", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const id1 = scheduleReminder("inv_1", NOW + 5_000, cb1);
    const id2 = scheduleReminder("inv_2", NOW + 10_000, cb2);

    expect(typeof id1).toBe("string");
    expect(id1.length).toBeGreaterThan(0);
    expect(id1).not.toBe(id2);

    vi.advanceTimersByTime(4_999);
    expect(cb1).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb1).toHaveBeenCalledWith("inv_1");
    expect(cb2).not.toHaveBeenCalled();

    vi.advanceTimersByTime(5_000);
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledWith("inv_2");
  });

  it("cancelReminder before fire returns true and prevents callback even after scheduled time passes", () => {
    const cb = vi.fn();
    const id = scheduleReminder("inv_early_paid", NOW + 10_000, cb);

    expect(cancelReminder(id)).toBe(true);
    expect(cancelReminder(id)).toBe(false);

    vi.advanceTimersByTime(60_000);
    expect(cb).not.toHaveBeenCalled();
  });

  it("cancelReminder returns false for unknown IDs", () => {
    expect(cancelReminder("unknown-reminder-id")).toBe(false);
    expect(cancelReminder("")).toBe(false);
  });

  it("cancelReminder returns false for already-fired reminders", () => {
    const cb = vi.fn();
    const id = scheduleReminder("inv_fired", NOW + 1_000, cb);

    vi.advanceTimersByTime(1_000);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cancelReminder(id)).toBe(false);
  });

  it("getPendingReminders returns only not-yet-fired, not-cancelled reminders", () => {
    const cb = vi.fn();
    const idFired = scheduleReminder("inv_fired", NOW + 1_000, cb);
    const idCancelled = scheduleReminder("inv_cancelled", NOW + 5_000, cb);
    const idPending = scheduleReminder("inv_pending", NOW + 10_000, cb);

    expect(getPendingReminders()).toEqual([
      { reminderId: idFired, invoiceId: "inv_fired", remindAt: NOW + 1_000 },
      { reminderId: idCancelled, invoiceId: "inv_cancelled", remindAt: NOW + 5_000 },
      { reminderId: idPending, invoiceId: "inv_pending", remindAt: NOW + 10_000 },
    ]);

    expect(cancelReminder(idCancelled)).toBe(true);
    expect(getPendingReminders()).toEqual([
      { reminderId: idFired, invoiceId: "inv_fired", remindAt: NOW + 1_000 },
      { reminderId: idPending, invoiceId: "inv_pending", remindAt: NOW + 10_000 },
    ]);

    vi.advanceTimersByTime(1_000);
    expect(getPendingReminders()).toEqual([
      { reminderId: idPending, invoiceId: "inv_pending", remindAt: NOW + 10_000 },
    ]);
  });

  it("clearAllReminders cancels all pending timers and empties getPendingReminders", () => {
    const cb = vi.fn();
    scheduleReminder("inv_a", NOW + 2_000, cb);
    scheduleReminder("inv_b", NOW + 4_000, cb);

    expect(getPendingReminders()).toHaveLength(2);
    clearAllReminders();
    expect(getPendingReminders()).toEqual([]);

    vi.advanceTimersByTime(10_000);
    expect(cb).not.toHaveBeenCalled();
  });

  it("marks reminder as fired before invoking callback so re-entrant cancel returns false", () => {
    let reentrantCancelResult: boolean | null = null;
    let pendingCountInCallback = -1;
    let id = "";

    id = scheduleReminder("inv_reentrant", NOW + 500, () => {
      reentrantCancelResult = cancelReminder(id);
      pendingCountInCallback = getPendingReminders().length;
    });

    vi.advanceTimersByTime(500);
    expect(reentrantCancelResult).toBe(false);
    expect(pendingCountInCallback).toBe(0);
  });

  it("rejects invalid invoiceId or non-finite remindAt", () => {
    const cb = vi.fn();
    expect(() => scheduleReminder("", NOW + 1_000, cb)).toThrow(/invoiceId/);
    expect(() => scheduleReminder("inv_bad", Number.NaN, cb)).toThrow(/remindAt/);
    expect(() => scheduleReminder("inv_bad", Number.POSITIVE_INFINITY, cb)).toThrow(/remindAt/);
  });
});
