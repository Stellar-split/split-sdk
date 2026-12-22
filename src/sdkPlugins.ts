/** Lifecycle hook names a plugin may subscribe to. */
export type PluginHookName = 'init' | 'beforeRequest' | 'afterResponse' | 'destroy';

export type PluginHookHandler = (...args: unknown[]) => void | Promise<void>;

/** A single installable SDK plugin. */
export interface SdkPlugin {
  name: string;
  hooks?: Partial<Record<PluginHookName, PluginHookHandler>>;
  /** Arbitrary API this plugin exposes to callers via `getPluginApi`. */
  api?: Record<string, unknown>;
}

/**
 * A minimal plugin host: loads plugins, fires their lifecycle hooks in
 * registration order, and exposes each plugin's public API by name.
 */
export class SdkPluginManager {
  private readonly plugins = new Map<string, SdkPlugin>();
  private destroyed = false;

  /** Loads `plugin`, firing its `init` hook immediately if present. */
  async load(plugin: SdkPlugin): Promise<void> {
    if (this.destroyed) {
      throw new Error('SdkPluginManager: cannot load a plugin after destroy()');
    }
    if (this.plugins.has(plugin.name)) {
      throw new Error(`SdkPluginManager: plugin "${plugin.name}" is already loaded`);
    }
    this.plugins.set(plugin.name, plugin);
    await plugin.hooks?.init?.();
  }

  /** `true` iff a plugin with this name is currently loaded. */
  isLoaded(name: string): boolean {
    return this.plugins.has(name);
  }

  /** Names of every currently loaded plugin, in registration order. */
  listPlugins(): string[] {
    return Array.from(this.plugins.keys());
  }

  /** Fires `hookName` on every loaded plugin that defines it, in
   * registration order, awaiting each in turn. */
  async fireHook(hookName: PluginHookName, ...args: unknown[]): Promise<void> {
    for (const plugin of this.plugins.values()) {
      await plugin.hooks?.[hookName]?.(...args);
    }
  }

  /** Returns the named plugin's exposed API, or `undefined` if the plugin
   * is not loaded or exposes no API. */
  getPluginApi(name: string): Record<string, unknown> | undefined {
    return this.plugins.get(name)?.api;
  }

  /** Unloads `name`, firing its `destroy` hook first if present. */
  async unload(name: string): Promise<void> {
    const plugin = this.plugins.get(name);
    if (!plugin) {
      return;
    }
    await plugin.hooks?.destroy?.();
    this.plugins.delete(name);
  }

  /** Fires every loaded plugin's `destroy` hook and clears the registry.
   * The manager cannot load new plugins afterward. */
  async destroy(): Promise<void> {
    await this.fireHook('destroy');
    this.plugins.clear();
    this.destroyed = true;
  }
}
