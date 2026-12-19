import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { TransactionBuilder } from '../transactionBuilder.js';

describe('TransactionBuilder (#1388)', () => {
  it('creates a transaction id and records the created step', () => {
    const builder = new TransactionBuilder();

    expect(builder.getTransactionId()).toMatch(/^tx_\d+_[a-z0-9]+$/);
    expect(builder.create()).toBe(builder);
    expect(builder.getCurrentStep()).toBe('created');
  });

  it('emits lifecycle events in order with a stable transaction id', () => {
    const emitter = new EventEmitter();
    const events: Array<{ type: string; transactionId: string; success: boolean }> = [];
    emitter.on('transaction', (event) => events.push(event));
    const builder = new TransactionBuilder({ emitter });

    builder.create({ source: 'test' }).simulate().sign().submit().confirm();

    expect(events.map(({ type }) => type)).toEqual([
      'created', 'simulated', 'signed', 'submitted', 'confirmed',
    ]);
    expect(new Set(events.map(({ transactionId }) => transactionId))).toEqual(
      new Set([builder.getTransactionId()]),
    );
    expect(events.every(({ success }) => success)).toBe(true);
    expect(events[0]).toMatchObject({ details: { source: 'test' } });
  });

  it('emits failed step details and updates current step', () => {
    const emitter = new EventEmitter();
    const listener = vi.fn();
    emitter.on('transaction', listener);
    const builder = new TransactionBuilder({ emitter });

    expect(builder.fail('simulation rejected', { operation: 'payment' })).toBe(builder);

    expect(builder.getCurrentStep()).toBe('error');
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      type: 'error',
      success: false,
      error: 'simulation rejected',
      details: { operation: 'payment' },
    }));
  });
});
