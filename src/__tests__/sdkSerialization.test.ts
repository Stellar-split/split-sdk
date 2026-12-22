import { SdkSerializer } from '../sdkSerialization';

describe('SdkSerializer', () => {
  it('round-trips plain JSON-compatible values', () => {
    const s = new SdkSerializer();
    const value = { a: 1, b: ['x', 'y'], c: null };
    expect(s.deserialize(s.serialize(value))).toEqual(value);
  });

  it('serializes to a plain JSON string when no custom types are involved', () => {
    const s = new SdkSerializer();
    expect(s.serialize({ a: 1 })).toBe(JSON.stringify({ a: 1 }));
  });

  it('round-trips a registered custom type (Date)', () => {
    const s = new SdkSerializer();
    s.registerType({
      tag: 'Date',
      test: (v): v is Date => v instanceof Date,
      encode: (v: Date) => v.toISOString(),
      decode: (v) => new Date(v as string),
    });
    const value = { when: new Date('2024-01-01T00:00:00.000Z') };
    const round = s.deserialize<{ when: Date }>(s.serialize(value));
    expect(round.when).toBeInstanceOf(Date);
    expect(round.when.toISOString()).toBe('2024-01-01T00:00:00.000Z');
  });

  it('round-trips a custom type nested inside an array', () => {
    const s = new SdkSerializer();
    s.registerType({
      tag: 'BigInt',
      test: (v): v is bigint => typeof v === 'bigint',
      encode: (v: bigint) => v.toString(),
      decode: (v) => BigInt(v as string),
    });
    const value = [1n, 2n, 3n];
    const round = s.deserialize<bigint[]>(s.serialize(value));
    expect(round).toEqual([1n, 2n, 3n]);
  });

  it('throws when deserializing a tag with no registered codec', () => {
    const s = new SdkSerializer();
    const text = JSON.stringify({ __type: 'Unknown', value: 1 });
    expect(() => s.deserialize(text)).toThrow(/no codec registered/);
  });

  it('supports multiple distinct custom types in the same value', () => {
    const s = new SdkSerializer();
    s.registerType({
      tag: 'Date',
      test: (v): v is Date => v instanceof Date,
      encode: (v: Date) => v.toISOString(),
      decode: (v) => new Date(v as string),
    });
    s.registerType({
      tag: 'BigInt',
      test: (v): v is bigint => typeof v === 'bigint',
      encode: (v: bigint) => v.toString(),
      decode: (v) => BigInt(v as string),
    });
    const value = { when: new Date('2024-01-01T00:00:00.000Z'), amount: 42n };
    const round = s.deserialize<{ when: Date; amount: bigint }>(s.serialize(value));
    expect(round.when).toBeInstanceOf(Date);
    expect(round.amount).toBe(42n);
  });
});
