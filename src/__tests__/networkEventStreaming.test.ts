import { describe, expect, it, vi } from "vitest";
import { HorizonStreamManager, InMemoryCursorStore, type HorizonCallBuilderLike, type HorizonStreamRecord } from "../horizon/HorizonStreamManager.js";

interface RecordEvent extends HorizonStreamRecord { kind: string }

function streamHarness() {
  const streams: Array<{ onmessage: (event: RecordEvent) => void; onerror: (error: unknown) => void; close: ReturnType<typeof vi.fn> }> = [];
  const source = vi.fn(() => ({
    cursor: vi.fn(function (this: unknown) { return this; }),
    stream: vi.fn((handlers: { onmessage?: (event: RecordEvent) => void; onerror?: (error: unknown) => void }) => {
      const item = { onmessage: handlers.onmessage!, onerror: handlers.onerror!, close: vi.fn() };
      streams.push(item);
      return item.close;
    }),
  }) as unknown as HorizonCallBuilderLike<RecordEvent>);
  return { source, streams };
}

describe("HorizonStreamManager", () => {
  it("starts a stream for the requested account", () => {
    const { source } = streamHarness();
    const manager = new HorizonStreamManager<RecordEvent>({ source });
    manager.start("GACCOUNT", vi.fn());
    expect(source).toHaveBeenCalledWith("GACCOUNT");
    manager.stop();
  });

  it("delivers new events and persists the paging cursor", () => {
    const { source, streams } = streamHarness();
    const store = new InMemoryCursorStore();
    const handler = vi.fn();
    const manager = new HorizonStreamManager<RecordEvent>({ source, cursorStore: store });
    manager.start("GACCOUNT", handler);
    const event = { paging_token: "10", kind: "payment" };
    streams[0]!.onmessage(event);
    expect(handler).toHaveBeenCalledWith(event);
    expect(manager.getCursor()).toBe("10");
    expect(store.get("stellar-split:horizon-cursor:GACCOUNT")).toBe("10");
    manager.stop();
  });

  it("ignores duplicate paging tokens", () => {
    const { source, streams } = streamHarness();
    const handler = vi.fn();
    const manager = new HorizonStreamManager<RecordEvent>({ source });
    manager.start("GACCOUNT", handler);
    const event = { paging_token: "10", kind: "payment" };
    streams[0]!.onmessage(event);
    streams[0]!.onmessage(event);
    expect(handler).toHaveBeenCalledTimes(1);
    manager.stop();
  });

  it("resumes a new stream from the persisted cursor", () => {
    const { source } = streamHarness();
    const store = new InMemoryCursorStore();
    store.set("stellar-split:horizon-cursor:GACCOUNT", "42");
    const manager = new HorizonStreamManager<RecordEvent>({ source, cursorStore: store });
    manager.start("GACCOUNT", vi.fn());
    expect(manager.getCursor()).toBe("42");
    manager.stop();
  });

  it("stops the active stream and is safe to stop more than once", () => {
    const { source, streams } = streamHarness();
    const manager = new HorizonStreamManager<RecordEvent>({ source });
    manager.start("GACCOUNT", vi.fn());
    manager.stop();
    manager.stop();
    expect(streams[0]!.close).toHaveBeenCalledTimes(1);
  });

  it("emits reconnect lifecycle events after a stream error", () => {
    vi.useFakeTimers();
    try {
      const { source, streams } = streamHarness();
      const manager = new HorizonStreamManager<RecordEvent>({ source, reconnectDelayMs: 5 });
      const reconnecting = vi.fn();
      const reconnected = vi.fn();
      manager.on("stream:reconnecting", reconnecting);
      manager.on("stream:reconnected", reconnected);
      manager.start("GACCOUNT", vi.fn());
      streams[0]!.onerror(new Error("connection lost"));
      expect(reconnecting).toHaveBeenCalledWith(expect.objectContaining({ accountId: "GACCOUNT", attempt: 1, delayMs: 5 }));
      vi.advanceTimersByTime(5);
      expect(source).toHaveBeenCalledTimes(2);
      expect(reconnected).toHaveBeenCalledTimes(1);
      manager.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
