import { TokenMetadataStore } from '../tokenMetadata';

describe('TokenMetadataStore', () => {
  it('stores initial metadata at version 1', () => {
    const store = new TokenMetadataStore();
    const record = store.set('XLM', { name: 'Stellar Lumens', symbol: 'XLM', decimals: 7 });
    expect(record.version).toBe(1);
    expect(store.get('XLM')?.fields.symbol).toBe('XLM');
  });

  it('rejects setting metadata twice for the same asset', () => {
    const store = new TokenMetadataStore();
    store.set('XLM', { name: 'Stellar Lumens', symbol: 'XLM', decimals: 7 });
    expect(() => store.set('XLM', { name: 'x', symbol: 'x', decimals: 0 })).toThrow();
  });

  it('rejects metadata missing a required field', () => {
    const store = new TokenMetadataStore();
    expect(() => store.set('XLM', { name: '', symbol: 'XLM', decimals: 7 })).toThrow();
  });

  it('rejects a negative or non-integer decimals value', () => {
    const store = new TokenMetadataStore();
    expect(() => store.set('XLM', { name: 'x', symbol: 'XLM', decimals: -1 })).toThrow();
    expect(() => store.set('XLM', { name: 'x', symbol: 'XLM', decimals: 1.5 })).toThrow();
  });

  it('update() merges a patch and bumps the version', () => {
    const store = new TokenMetadataStore();
    store.set('XLM', { name: 'Stellar Lumens', symbol: 'XLM', decimals: 7 });
    const updated = store.update('XLM', { name: 'Stellar Lumens v2' });
    expect(updated.version).toBe(2);
    expect(updated.fields.name).toBe('Stellar Lumens v2');
    expect(updated.fields.symbol).toBe('XLM');
  });

  it('update() throws for an asset with no stored metadata', () => {
    const store = new TokenMetadataStore();
    expect(() => store.update('XLM', { name: 'x' })).toThrow();
  });

  it('getHistory() returns every version in order', () => {
    const store = new TokenMetadataStore();
    store.set('XLM', { name: 'v1', symbol: 'XLM', decimals: 7 });
    store.update('XLM', { name: 'v2' });
    store.update('XLM', { name: 'v3' });
    const history = store.getHistory('XLM');
    expect(history.map((r) => r.fields.name)).toEqual(['v1', 'v2', 'v3']);
  });

  it('getVersion() and remove() work as expected', () => {
    const store = new TokenMetadataStore();
    store.set('XLM', { name: 'v1', symbol: 'XLM', decimals: 7 });
    store.update('XLM', { name: 'v2' });
    expect(store.getVersion('XLM', 1)?.fields.name).toBe('v1');
    expect(store.getVersion('XLM', 99)).toBeUndefined();

    store.remove('XLM');
    expect(store.get('XLM')).toBeUndefined();
    expect(store.getHistory('XLM')).toEqual([]);
  });
});
