import { vi } from 'vitest';
import { TransferHookRegistry, TransferContext } from '../transferHooks';

function ctx(overrides: Partial<TransferContext> = {}): TransferContext {
  return { from: 'alice', to: 'bob', amount: 100, asset: 'XLM', ...overrides };
}

describe('TransferHookRegistry', () => {
  it('runs a registered hook and returns its result', async () => {
    const registry = new TransferHookRegistry();
    registry.register((c) => ({ ...c, amount: c.amount - 1 }));
    const result = await registry.run(ctx());
    expect(result.amount).toBe(99);
  });

  it('runs multiple hooks in registration order, threading context', async () => {
    const registry = new TransferHookRegistry();
    const order: number[] = [];
    registry.register((c) => {
      order.push(1);
      return c;
    });
    registry.register((c) => {
      order.push(2);
      return c;
    });
    await registry.run(ctx());
    expect(order).toEqual([1, 2]);
  });

  it('a hook can reject the transfer by throwing', async () => {
    const registry = new TransferHookRegistry();
    registry.register(() => {
      throw new Error('compliance check failed');
    });
    await expect(registry.run(ctx())).rejects.toThrow('compliance check failed');
  });

  it('a later hook never runs after an earlier hook throws', async () => {
    const registry = new TransferHookRegistry();
    const later = vi.fn((c: TransferContext) => c);
    registry.register(() => {
      throw new Error('boom');
    });
    registry.register(later);
    await expect(registry.run(ctx())).rejects.toThrow();
    expect(later).not.toHaveBeenCalled();
  });

  it('count() reflects registrations and clear()', () => {
    const registry = new TransferHookRegistry();
    expect(registry.count()).toBe(0);
    registry.register((c) => c);
    expect(registry.count()).toBe(1);
    registry.clear();
    expect(registry.count()).toBe(0);
  });

  it('run() with no registered hooks returns the context unchanged', async () => {
    const registry = new TransferHookRegistry();
    const input = ctx();
    expect(await registry.run(input)).toEqual(input);
  });
});
