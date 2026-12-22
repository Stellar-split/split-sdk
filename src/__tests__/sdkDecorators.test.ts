import { Tag, MethodTag, Logged, getClassTags, getMethodTags } from '../sdkDecorators';

@Tag('service')
class Example {
  @MethodTag('readonly')
  @Logged((msg) => Example.lastLog = msg)
  greet(name: string): string {
    return `hello ${name}`;
  }

  static lastLog = '';
}

describe('sdkDecorators', () => {
  it('tags a class via the class decorator', () => {
    const instance = new Example();
    expect(getClassTags(instance)).toEqual(['service']);
  });

  it('returns an empty array for an undecorated class', () => {
    class Plain {}
    expect(getClassTags(new Plain())).toEqual([]);
  });

  it('tags a method via the method decorator', () => {
    const instance = new Example();
    expect(getMethodTags(instance, 'greet')).toEqual(['readonly']);
  });

  it('returns an empty array for an untagged method', () => {
    const instance = new Example();
    expect(getMethodTags(instance, 'missing')).toEqual([]);
  });

  it('Logged wraps the method and still returns its result', () => {
    const instance = new Example();
    expect(instance.greet('world')).toBe('hello world');
  });

  it('Logged invokes the provided logger with call details', () => {
    const instance = new Example();
    instance.greet('world');
    expect(Example.lastLog).toContain('greet');
    expect(Example.lastLog).toContain('world');
  });

  it('multiple instances of the same class share class-level tags', () => {
    const a = new Example();
    const b = new Example();
    expect(getClassTags(a)).toEqual(getClassTags(b));
  });
});
