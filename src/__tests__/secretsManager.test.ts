import { SecretsManager, InMemoryCipher } from '../secrets';

describe('SecretsManager', () => {
  let manager: SecretsManager;
  let now: number;

  beforeEach(() => {
    now = 1_000;
    manager = new SecretsManager({
      cipher: new InMemoryCipher('test-encryption-key-32-bytes-long!'),
      now: () => now,
    });
  });

  describe('storage', () => {
    it('stores and retrieves a secret value', () => {
      manager.set('api-key', 'super-secret-value');
      expect(manager.get('api-key')).toBe('super-secret-value');
    });

    it('does not expose plaintext in the stored record', () => {
      const record = manager.set('api-key', 'super-secret-value');
      expect(JSON.stringify(record)).not.toContain('super-secret-value');
    });

    it('throws when retrieving an unknown secret', () => {
      expect(() => manager.get('missing')).toThrow();
    });

    it('deletes a secret', () => {
      manager.set('api-key', 'value');
      expect(manager.delete('api-key')).toBe(true);
      expect(manager.has('api-key')).toBe(false);
    });
  });

  describe('versioning', () => {
    it('creates a new version on each set and keeps the history', () => {
      manager.set('api-key', 'v1');
      const record = manager.set('api-key', 'v2');
      expect(record.versions.map((v) => v.version)).toEqual([1, 2]);
      expect(record.currentVersion).toBe(2);
    });

    it('retrieves a specific version', () => {
      manager.set('api-key', 'v1');
      manager.set('api-key', 'v2');
      expect(manager.getVersion('api-key', 1)).toBe('v1');
      expect(manager.getVersion('api-key', 2)).toBe('v2');
      expect(manager.get('api-key')).toBe('v2');
    });
  });

  describe('rotation', () => {
    it('rotates a secret producing a new version', () => {
      manager.set('api-key', 'v1');
      expect(manager.rotate('api-key', 'v2-rotated').currentVersion).toBe(2);
      expect(manager.get('api-key')).toBe('v2-rotated');
    });

    it('rotates secrets whose policy age has elapsed', () => {
      manager.set('api-key', 'v1', { maxAgeMs: 1000 });
      expect(manager.rotateDue(() => 'v2')).toEqual([]);
      now += 1000;
      expect(manager.rotateDue(() => 'v2')).toEqual(['api-key']);
      expect(manager.get('api-key')).toBe('v2');
    });
  });

  describe('tracking', () => {
    it('lists metadata for each secret', () => {
      manager.set('a', '1');
      manager.set('b', '2');
      expect(manager.list().map((r) => r.name).sort()).toEqual(['a', 'b']);
      expect(manager.getAccessLog().map((e) => e.action)).toEqual(['write', 'write']);
    });
  });
});
