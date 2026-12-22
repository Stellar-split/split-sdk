export type EventListener<TPayload = unknown> = (payload: TPayload) => void;

export interface SdkEventMap {
  [event: string]: unknown;
}

/**
 * A typed event emitter: listeners are registered per named event and
 * invoked synchronously in registration order on emit. A listener that
 * throws is isolated — its error is routed to any registered `error`
 * listeners instead of aborting the remaining listeners for that emit.
 */
export class SdkEventEmitter<TEvents extends SdkEventMap = SdkEventMap> {
  private readonly listeners = new Map<keyof TEvents, Set<EventListener<any>>>();

  /** Registers `listener` for `event`, returning an unsubscribe function. */
  on<K extends keyof TEvents>(event: K, listener: EventListener<TEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => this.off(event, listener);
  }

  /** Registers `listener` for `event`, automatically removing it after
   * its first invocation. */
  once<K extends keyof TEvents>(event: K, listener: EventListener<TEvents[K]>): () => void {
    const wrapped: EventListener<TEvents[K]> = (payload) => {
      this.off(event, wrapped);
      listener(payload);
    };
    return this.on(event, wrapped);
  }

  /** Removes `listener` from `event`, if it was registered. */
  off<K extends keyof TEvents>(event: K, listener: EventListener<TEvents[K]>): void {
    this.listeners.get(event)?.delete(listener);
  }

  /** Invokes every listener registered for `event` with `payload`, in
   * registration order. Listener errors are caught and forwarded to any
   * `error` listeners rather than propagating out of `emit`. */
  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) {
      return;
    }
    for (const listener of [...set]) {
      try {
        listener(payload);
      } catch (err) {
        const errorListeners = this.listeners.get('error' as keyof TEvents);
        if (errorListeners && event !== ('error' as keyof TEvents)) {
          for (const errorListener of [...errorListeners]) {
            errorListener(err);
          }
        } else if (event !== ('error' as keyof TEvents)) {
          throw err;
        }
      }
    }
  }

  /** Number of listeners currently registered for `event`. */
  listenerCount<K extends keyof TEvents>(event: K): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  /** Removes every listener for `event`, or for every event if omitted. */
  removeAllListeners<K extends keyof TEvents>(event?: K): void {
    if (event === undefined) {
      this.listeners.clear();
    } else {
      this.listeners.delete(event);
    }
  }
}
