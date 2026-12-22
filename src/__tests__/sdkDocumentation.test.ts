import { SdkDocumentationGenerator } from '../sdkDocumentation';

describe('SdkDocumentationGenerator', () => {
  it('registers and retrieves a doc entry', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'foo', description: 'does foo things' });
    expect(docs.get('foo')?.description).toBe('does foo things');
  });

  it('returns undefined for an unregistered entry', () => {
    const docs = new SdkDocumentationGenerator();
    expect(docs.get('missing')).toBeUndefined();
  });

  it('lists every registered entry name', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'a', description: 'a' });
    docs.register({ name: 'b', description: 'b' });
    expect(docs.list()).toEqual(['a', 'b']);
  });

  it('re-registering a name overwrites the previous entry', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'foo', description: 'v1' });
    docs.register({ name: 'foo', description: 'v2' });
    expect(docs.get('foo')?.description).toBe('v2');
    expect(docs.list()).toEqual(['foo']);
  });

  it('renders a single entry to Markdown including its description', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'foo', description: 'does foo things' });
    const markdown = docs.toMarkdown('foo');
    expect(markdown).toContain('## foo');
    expect(markdown).toContain('does foo things');
  });

  it('renders registered examples as fenced code blocks', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'foo', description: 'desc', examples: ['const x = foo();'] });
    const markdown = docs.toMarkdown('foo');
    expect(markdown).toContain('```ts');
    expect(markdown).toContain('const x = foo();');
  });

  it('toMarkdown() with no argument renders every entry', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'a', description: 'desc a' });
    docs.register({ name: 'b', description: 'desc b' });
    const markdown = docs.toMarkdown();
    expect(markdown).toContain('## a');
    expect(markdown).toContain('## b');
  });

  it('listSince() filters entries by version, including equal versions', () => {
    const docs = new SdkDocumentationGenerator();
    docs.register({ name: 'old', description: 'old', since: '0.1.0' });
    docs.register({ name: 'new', description: 'new', since: '0.3.0' });
    const result = docs.listSince('0.3.0').map((e) => e.name);
    expect(result).toEqual(['new']);
  });
});
