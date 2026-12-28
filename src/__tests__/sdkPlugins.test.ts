import { vi } from 'vitest';
import { SdkPluginManager } from '../sdkPlugins';

describe('SdkPluginManager', () => {
  it('loads a plugin and lists it', async () => {
    const mgr = new SdkPluginManager();
    await mgr.load({ name: 'foo' });
    expect(mgr.isLoaded('foo')).toBe(true);
    expect(mgr.listPlugins()).toEqual(['foo']);
  });

  it('rejects loading a plugin with a duplicate name', async () => {
    const mgr = new SdkPluginManager();
    await mgr.load({ name: 'foo' });
    await expect(mgr.load({ name: 'foo' })).rejects.toThrow();
  });

  it('fires the init hook on load', async () => {
    const mgr = new SdkPluginManager();
    const init = vi.fn();
    await mgr.load({ name: 'foo', hooks: { init } });
    expect(init).toHaveBeenCalledTimes(1);
  });

  it('fires a hook across all loaded plugins in registration order', async () => {
    const mgr = new SdkPluginManager();
    const order: string[] = [];
    await mgr.load({ name: 'a', hooks: { beforeRequest: () => { order.push('a'); } } });
    await mgr.load({ name: 'b', hooks: { beforeRequest: () => { order.push('b'); } } });
    await mgr.fireHook('beforeRequest');
    expect(order).toEqual(['a', 'b']);
  });

  it('passes arguments through to hook handlers', async () => {
    const mgr = new SdkPluginManager();
    const handler = vi.fn();
    await mgr.load({ name: 'foo', hooks: { afterResponse: handler } });
    await mgr.fireHook('afterResponse', { status: 200 });
    expect(handler).toHaveBeenCalledWith({ status: 200 });
  });

  it('exposes a plugin api by name', async () => {
    const mgr = new SdkPluginManager();
    await mgr.load({ name: 'foo', api: { greet: () => 'hi' } });
    expect(mgr.getPluginApi('foo')?.greet).toBeDefined();
    expect(mgr.getPluginApi('missing')).toBeUndefined();
  });

  it('unloads a plugin and fires its destroy hook', async () => {
    const mgr = new SdkPluginManager();
    const destroy = vi.fn();
    await mgr.load({ name: 'foo', hooks: { destroy } });
    await mgr.unload('foo');
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(mgr.isLoaded('foo')).toBe(false);
  });

  it('destroy() tears down all plugins and blocks further loads', async () => {
    const mgr = new SdkPluginManager();
    const destroy = vi.fn();
    await mgr.load({ name: 'foo', hooks: { destroy } });
    await mgr.destroy();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(mgr.listPlugins()).toEqual([]);
    await expect(mgr.load({ name: 'bar' })).rejects.toThrow();
  });
});
