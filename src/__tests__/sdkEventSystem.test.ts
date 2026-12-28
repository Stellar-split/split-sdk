import { vi } from 'vitest';
import { SdkEventEmitter } from '../sdkEventSystem';

describe('SdkEventEmitter', () => {
  it('invokes listeners registered for an event', () => {
    const emitter = new SdkEventEmitter<{ ping: number }>();
    const listener = vi.fn();
    emitter.on('ping', listener);
    emitter.emit('ping', 1);
    expect(listener).toHaveBeenCalledWith(1);
  });

  it('invokes multiple listeners in registration order', () => {
    const emitter = new SdkEventEmitter<{ ping: number }>();
    const order: number[] = [];
    emitter.on('ping', () => order.push(1));
    emitter.on('ping', () => order.push(2));
    emitter.emit('ping', 0);
    expect(order).toEqual([1, 2]);
  });

  it('on() returns an unsubscribe function', () => {
    const emitter = new SdkEventEmitter<{ ping: number }>();
    const listener = vi.fn();
    const unsubscribe = emitter.on('ping', listener);
    unsubscribe();
    emitter.emit('ping', 1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('off() removes a specific listener', () => {
    const emitter = new SdkEventEmitter<{ ping: number }>();
    const listener = vi.fn();
    emitter.on('ping', listener);
    emitter.off('ping', listener);
    emitter.emit('ping', 1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('once() fires exactly one time', () => {
    const emitter = new SdkEventEmitter<{ ping: number }>();
    const listener = vi.fn();
    emitter.once('ping', listener);
    emitter.emit('ping', 1);
    emitter.emit('ping', 2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(1);
  });

  it('routes a listener error to registered error listeners', () => {
    const emitter = new SdkEventEmitter<{ ping: number; error: unknown }>();
    const errorListener = vi.fn();
    emitter.on('error', errorListener);
    emitter.on('ping', () => {
      throw new Error('boom');
    });
    expect(() => emitter.emit('ping', 1)).not.toThrow();
    expect(errorListener).toHaveBeenCalled();
  });

  it('listenerCount reflects registrations and removals', () => {
    const emitter = new SdkEventEmitter<{ ping: number }>();
    expect(emitter.listenerCount('ping')).toBe(0);
    const listener = vi.fn();
    emitter.on('ping', listener);
    expect(emitter.listenerCount('ping')).toBe(1);
    emitter.off('ping', listener);
    expect(emitter.listenerCount('ping')).toBe(0);
  });

  it('removeAllListeners clears every event when called with no argument', () => {
    const emitter = new SdkEventEmitter<{ a: number; b: number }>();
    emitter.on('a', vi.fn());
    emitter.on('b', vi.fn());
    emitter.removeAllListeners();
    expect(emitter.listenerCount('a')).toBe(0);
    expect(emitter.listenerCount('b')).toBe(0);
  });
});
