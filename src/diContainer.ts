/** Minimal dependency injection container with lifecycles and parent inheritance. */

export type Lifecycle = "singleton" | "transient";
export type Factory<T> = (container: DIContainer) => T;

interface Registration<T = unknown> {
  factory: Factory<T>;
  lifecycle: Lifecycle;
  instance?: T;
  resolved?: boolean;
  dispose?: (instance: T) => void;
}

export class DIContainer {
  protected registrations = new Map<string, Registration>();
  private resolutions = new Map<string, number>();
  private resolving: string[] = [];

  constructor(private parent?: DIContainer) {}

  register<T>(
    token: string,
    factory: Factory<T>,
    opts: { lifecycle?: Lifecycle; dispose?: (instance: T) => void } = {}
  ): this {
    this.registrations.set(token, {
      factory,
      lifecycle: opts.lifecycle ?? "singleton",
      dispose: opts.dispose as ((i: unknown) => void) | undefined,
    });
    return this;
  }

  registerValue<T>(token: string, value: T): this {
    return this.register(token, () => value);
  }

  has(token: string): boolean {
    return this.registrations.has(token) || (this.parent?.has(token) ?? false);
  }

  resolve<T>(token: string): T {
    const reg = this.registrations.get(token);
    if (!reg) {
      if (this.parent) return this.parent.resolve<T>(token);
      throw new Error(`No provider registered for "${token}"`);
    }
    if (this.resolving.includes(token)) {
      throw new Error(`Circular dependency: ${[...this.resolving, token].join(" -> ")}`);
    }
    if (reg.lifecycle === "singleton" && reg.resolved) return reg.instance as T;

    this.resolving.push(token);
    try {
      const instance = reg.factory(this) as T;
      if (reg.lifecycle === "singleton") {
        reg.instance = instance;
        reg.resolved = true;
      }
      this.resolutions.set(token, (this.resolutions.get(token) ?? 0) + 1);
      return instance;
    } finally {
      this.resolving.pop();
    }
  }

  /** Create a child container that falls back to this one. */
  createChild(): DIContainer {
    return new DIContainer(this);
  }

  /** Number of times each token's factory ran in this container. */
  getResolutionCounts(): Record<string, number> {
    return Object.fromEntries(this.resolutions);
  }

  /** Dispose resolved singletons in this container and clear registrations. */
  dispose(): void {
    for (const reg of this.registrations.values()) {
      if (reg.resolved && reg.dispose) reg.dispose(reg.instance);
    }
    this.registrations.clear();
  }
}

/** Token-keyed DI container with registration, resolution and lifecycle management. */
export class DependencyInjectionContainer extends DIContainer {
  /** Register a class constructor as a factory for the given token. */
  registerClass<T>(
    token: string,
    ctor: new (...args: never[]) => T,
    opts: { lifecycle?: Lifecycle; dispose?: (instance: T) => void } = {}
  ): this {
    return this.register<T>(token, () => new ctor(), opts);
  }

  /** Register an already-constructed instance as a singleton value. */
  registerInstance<T>(token: string, instance: T): this {
    return this.registerValue(token, instance);
  }

  /** Resolve a token, returning the fallback when no provider is registered. */
  resolveOrDefault<T>(token: string, fallback: T): T {
    return this.has(token) ? this.resolve<T>(token) : fallback;
  }

  /** Tokens registered directly in this container. */
  getTokens(): string[] {
    return [...this.registrations.keys()];
  }
}

export { DIContainer as Container };
