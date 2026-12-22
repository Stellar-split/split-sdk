import { Validator, required, inRange, matchesPattern } from '../sdkValidation';

describe('Validator', () => {
  it('passes when there are no rule failures', () => {
    const v = new Validator<string>().addRule('required', required);
    expect(v.validate('hello')).toEqual({ valid: true, errors: [] });
  });

  it('collects a single rule failure with a prefixed message', () => {
    const v = new Validator<string>().addRule('required', required);
    expect(v.validate('')).toEqual({ valid: false, errors: ['required: value is required'] });
  });

  it('collects every failing rule, not just the first', () => {
    const v = new Validator<number>()
      .addRule('range', inRange(1, 10))
      .addRule('positive', (n) => (n > 0 ? undefined : 'must be positive'));
    const result = v.validate(-5);
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(2);
  });

  it('inRange rejects out-of-range and non-numeric values', () => {
    const rule = inRange(0, 100);
    expect(rule(50)).toBeUndefined();
    expect(rule(150)).toBe('value must be between 0 and 100');
    expect(rule(NaN)).toBe('value must be a number');
  });

  it('matchesPattern validates against a custom regex with a custom message', () => {
    const rule = matchesPattern(/^[A-Z]+$/, 'must be all uppercase letters');
    expect(rule('ABC')).toBeUndefined();
    expect(rule('abc')).toBe('must be all uppercase letters');
  });

  it('clear() removes all registered rules', () => {
    const v = new Validator<string>().addRule('required', required);
    v.clear();
    expect(v.validate('')).toEqual({ valid: true, errors: [] });
  });

  it('addRule returns the validator for chaining', () => {
    const v = new Validator<string>();
    expect(v.addRule('required', required)).toBe(v);
  });
});
