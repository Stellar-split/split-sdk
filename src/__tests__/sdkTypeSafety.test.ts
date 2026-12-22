import { brand, or, arrayOf, isString, isNumber, isBoolean, assertType } from '../sdkTypeSafety';

describe('sdkTypeSafety', () => {
  it('isString/isNumber/isBoolean narrow correctly', () => {
    expect(isString('x')).toBe(true);
    expect(isString(1)).toBe(false);
    expect(isNumber(1)).toBe(true);
    expect(isNumber(NaN)).toBe(false);
    expect(isBoolean(true)).toBe(true);
    expect(isBoolean('true')).toBe(false);
  });

  it('or() combines two guards into a union guard', () => {
    const guard = or(isString, isNumber);
    expect(guard('x')).toBe(true);
    expect(guard(1)).toBe(true);
    expect(guard(true)).toBe(false);
  });

  it('arrayOf() validates every element', () => {
    const guard = arrayOf(isNumber);
    expect(guard([1, 2, 3])).toBe(true);
    expect(guard([1, 'x', 3])).toBe(false);
    expect(guard([])).toBe(true);
  });

  it('arrayOf() rejects non-arrays', () => {
    const guard = arrayOf(isString);
    expect(guard('not an array')).toBe(false);
  });

  it('assertType passes silently when the guard matches', () => {
    expect(() => assertType('x', isString, 'name')).not.toThrow();
  });

  it('assertType throws a labeled TypeError when the guard fails', () => {
    expect(() => assertType(1, isString, 'name')).toThrow('name failed type assertion');
  });

  it('brand() preserves the underlying value', () => {
    const value = brand<string, 'AssetCode'>('XLM');
    expect(value).toBe('XLM');
    expect(isString(value)).toBe(true);
  });
});
