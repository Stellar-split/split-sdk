import { SdkExampleRegistry } from '../sdkExamples';

describe('SdkExampleRegistry', () => {
  it('registers and retrieves example metadata', () => {
    const registry = new SdkExampleRegistry();
    registry.register({ name: 'basic', description: 'basic usage', run: () => 1 });
    expect(registry.get('basic')?.description).toBe('basic usage');
  });

  it('lists every registered example name', () => {
    const registry = new SdkExampleRegistry();
    registry.register({ name: 'a', description: 'a', run: () => 1 });
    registry.register({ name: 'b', description: 'b', run: () => 2 });
    expect(registry.list()).toEqual(['a', 'b']);
  });

  it('filters examples by tag', () => {
    const registry = new SdkExampleRegistry();
    registry.register({ name: 'a', description: 'a', tags: ['payments'], run: () => 1 });
    registry.register({ name: 'b', description: 'b', tags: ['retry'], run: () => 2 });
    expect(registry.listByTag('payments').map((e) => e.name)).toEqual(['a']);
  });

  it('runs a registered example and returns its result', async () => {
    const registry = new SdkExampleRegistry();
    registry.register({ name: 'basic', description: 'basic', run: () => 42 });
    expect(await registry.run('basic')).toBe(42);
  });

  it('throws when running an unregistered example', async () => {
    const registry = new SdkExampleRegistry();
    await expect(registry.run('missing')).rejects.toThrow('unknown example');
  });

  it('runAll() captures a successful result per example', async () => {
    const registry = new SdkExampleRegistry();
    registry.register({ name: 'a', description: 'a', run: () => 'ok' });
    const results = await registry.runAll();
    expect(results.get('a')).toEqual({ ok: true, result: 'ok' });
  });

  it('runAll() captures a thrown error without aborting the rest', async () => {
    const registry = new SdkExampleRegistry();
    registry.register({
      name: 'broken',
      description: 'broken',
      run: () => {
        throw new Error('boom');
      },
    });
    registry.register({ name: 'fine', description: 'fine', run: () => 'ok' });
    const results = await registry.runAll();
    expect(results.get('broken')?.ok).toBe(false);
    expect(results.get('fine')).toEqual({ ok: true, result: 'ok' });
  });
});
