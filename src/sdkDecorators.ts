/**
 * Decorator support for SDK classes, built on the standard (stage-3,
 * context-based) ECMAScript decorators that TypeScript emits by default
 * (no `experimentalDecorators` needed). Tags applied via {@link Tag} are
 * tracked in module-local `WeakMap`s rather than `Symbol.metadata`, so
 * this works regardless of whether the host's `lib` includes it.
 */

const classTagsByConstructor = new WeakMap<Function, string[]>();
const methodTagsByConstructor = new WeakMap<Function, Map<string | symbol, string[]>>();

function methodTagsFor(ctor: Function): Map<string | symbol, string[]> {
  let map = methodTagsByConstructor.get(ctor);
  if (!map) {
    map = new Map();
    methodTagsByConstructor.set(ctor, map);
  }
  return map;
}

/** Class decorator factory that tags the decorated class with `tag`,
 * retrievable later via {@link getClassTags}. */
export function Tag(tag: string) {
  return function classDecorator<T extends new (...args: any[]) => any>(
    target: T,
    _context: ClassDecoratorContext,
  ): void {
    const existing = classTagsByConstructor.get(target) ?? [];
    existing.push(tag);
    classTagsByConstructor.set(target, existing);
  };
}

/** Method decorator factory that tags the decorated method with `tag`,
 * retrievable later via {@link getMethodTags}. Registration happens via
 * `context.addInitializer`, deferring until the owning class is fully
 * defined so the constructor reference used as the map key is stable. */
export function MethodTag(tag: string) {
  return function methodDecorator(
    value: Function,
    context: ClassMethodDecoratorContext,
  ): void {
    context.addInitializer(function (this: unknown) {
      const ctor = (this as object).constructor;
      const tags = methodTagsFor(ctor).get(context.name) ?? [];
      // Initializers run once per instance, so only record each tag once.
      if (!tags.includes(tag)) tags.push(tag);
      methodTagsFor(ctor).set(context.name, tags);
    });
  };
}

/** Method decorator that logs every call to the decorated method via
 * `logger` (defaults to `console.log`). */
export function Logged(logger: (message: string) => void = console.log) {
  return function methodDecorator<Args extends unknown[], Return>(
    value: (this: unknown, ...args: Args) => Return,
    context: ClassMethodDecoratorContext,
  ) {
    return function (this: unknown, ...args: Args): Return {
      logger(`${String(context.name)} called with ${JSON.stringify(args)}`);
      return value.apply(this, args);
    };
  };
}

/** Returns every tag applied to `instance`'s class via {@link Tag}. */
export function getClassTags(instance: object): string[] {
  return [...(classTagsByConstructor.get(instance.constructor) ?? [])];
}

/** Returns every tag applied to `methodName` on `instance`'s class via
 * {@link MethodTag}. */
export function getMethodTags(instance: object, methodName: string | symbol): string[] {
  return [...(methodTagsFor(instance.constructor).get(methodName) ?? [])];
}
