/** A type guard function: narrows `unknown` to `T`. */
export type TypeGuard<T> = (value: unknown) => value is T;

/** Branded/nominal type helper: produces a type indistinguishable from `T`
 * at the value level but incompatible with plain `T` at the type level,
 * so e.g. a raw `string` can't be passed where an `AssetCode` is expected
 * without going through {@link brand}. */
export type Branded<T, Brand extends string> = T & { readonly __brand: Brand };

/** Attaches a brand to a value that has already been validated by the
 * caller. Does not itself validate — pair with a {@link TypeGuard}. */
export function brand<T, Brand extends string>(value: T): Branded<T, Brand> {
  return value as Branded<T, Brand>;
}

/** Combines two type guards into a guard for their union. */
export function or<A, B>(a: TypeGuard<A>, b: TypeGuard<B>): TypeGuard<A | B> {
  return (value): value is A | B => a(value) || b(value);
}

/** Builds a type guard for `T[]` from a guard for `T`. */
export function arrayOf<T>(item: TypeGuard<T>): TypeGuard<T[]> {
  return (value): value is T[] => Array.isArray(value) && value.every((v) => item(v));
}

export const isString: TypeGuard<string> = (value): value is string => typeof value === 'string';
export const isNumber: TypeGuard<number> = (value): value is number =>
  typeof value === 'number' && !Number.isNaN(value);
export const isBoolean: TypeGuard<boolean> = (value): value is boolean => typeof value === 'boolean';

/**
 * Asserts `value` satisfies `guard`, narrowing its static type on success
 * and throwing a descriptive error (including `label` if given) otherwise.
 */
export function assertType<T>(value: unknown, guard: TypeGuard<T>, label = 'value'): asserts value is T {
  if (!guard(value)) {
    throw new TypeError(`${label} failed type assertion`);
  }
}

/** Infers the narrowed type a {@link TypeGuard} produces — useful for
 * deriving a type alias from a guard rather than writing it out twice. */
export type GuardedType<G> = G extends TypeGuard<infer T> ? T : never;
