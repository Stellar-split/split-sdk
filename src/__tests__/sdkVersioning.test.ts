import {
  SdkVersionManager,
  SdkVersionMigrationError,
  SdkVersionSunsetError,
  compareSemVer,
  formatSemVer,
  parseSemVer,
  satisfiesRange,
  type SdkDeprecationEvent,
} from '../sdkVersioning';

interface SampleConfig {
  schemaVersion: string;
  endpoint?: string;
  rpcUrl?: string;
  retries?: number;
  timeoutMs?: number;
}

describe('SdkVersionManager & SDK Versioning (#1530)', () => {
  it('parses, formats, and orders semantic versions including prereleases and build metadata', () => {
    const parsed = parseSemVer('v1.4.2-beta.3+sha.9f8e7d');
    expect(parsed).toEqual({
      major: 1,
      minor: 4,
      patch: 2,
      prerelease: ['beta', 3],
      build: ['sha', '9f8e7d'],
    });
    expect(formatSemVer(parsed)).toBe('1.4.2-beta.3+sha.9f8e7d');

    const ordered = ['2.0.0', '1.0.0-alpha.2', '1.0.0', '1.0.0-alpha.1', '1.0.0-beta'].sort(compareSemVer);
    expect(ordered).toEqual(['1.0.0-alpha.1', '1.0.0-alpha.2', '1.0.0-beta', '1.0.0', '2.0.0']);
    expect(compareSemVer('1.2.0+build.1', '1.2.0+build.2')).toBe(0);
    expect(() => parseSemVer('1.2')).toThrow(/Invalid semantic version/);
    expect(() => parseSemVer('01.2.3')).toThrow(/Invalid semantic version/);
  });

  it('tracks registered SDK releases, updates active version, and returns sorted history', () => {
    const manager = new SdkVersionManager({ currentVersion: '1.0.0' });
    manager.registerVersion({ version: '1.2.0', releasedAt: 3_000, notes: 'Batch splits' });
    manager.registerVersion({ version: '1.1.0', releasedAt: 2_000, notes: 'Retry helpers' });
    manager.registerVersion({ version: '2.0.0-rc.1', releasedAt: 4_000 });

    expect(manager.getCurrentVersion()).toBe('1.0.0');
    expect(manager.getLatestVersion()).toBe('1.2.0');
    expect(manager.getLatestVersion(true)).toBe('2.0.0-rc.1');
    expect(manager.getVersionHistory().map((r) => r.version)).toEqual([
      '1.0.0',
      '1.1.0',
      '1.2.0',
      '2.0.0-rc.1',
    ]);

    manager.setCurrentVersion('1.2.0');
    expect(manager.getCurrentVersion()).toBe('1.2.0');
  });

  it('evaluates SemVer range expressions including caret, tilde, hyphen, wildcards, and unions', () => {
    expect(satisfiesRange('1.4.2', '^1.2.0')).toBe(true);
    expect(satisfiesRange('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfiesRange('0.2.5', '^0.2.3')).toBe(true);
    expect(satisfiesRange('0.3.0', '^0.2.3')).toBe(false);
    expect(satisfiesRange('1.2.9', '~1.2.3')).toBe(true);
    expect(satisfiesRange('1.3.0', '~1.2.3')).toBe(false);
    expect(satisfiesRange('1.5.0', '1.2.0 - 1.8.0')).toBe(true);
    expect(satisfiesRange('1.9.1', '1.x')).toBe(true);
    expect(satisfiesRange('3.0.0', '^1.0.0 || >=2.5.0 <3.1.0')).toBe(true);
  });

  it('checks version compatibility across exact, minor/patch, 0.x, and major breaking upgrades', () => {
    const manager = new SdkVersionManager({ currentVersion: '2.2.0' });
    manager.registerVersion({
      version: '1.0.0',
      breakingChanges: ['Legacy v0 client signature removed'],
    });
    manager.registerVersion({
      version: '2.0.0',
      breakingChanges: ['createSplit returns BigInt stroops instead of string'],
    });
    manager.registerVersion({ version: '2.1.0' });

    const exact = manager.checkCompatibility('2.2.0');
    expect(exact.compatible).toBe(true);
    expect(exact.level).toBe('exact');

    const minorCompat = manager.checkCompatibility('2.0.0');
    expect(minorCompat.compatible).toBe(true);
    expect(minorCompat.level).toBe('minor');

    const majorBreaking = manager.checkCompatibility('1.4.0');
    expect(majorBreaking.compatible).toBe(false);
    expect(majorBreaking.level).toBe('major_breaking');
    expect(majorBreaking.breakingChanges).toEqual([
      'createSplit returns BigInt stroops instead of string',
    ]);
  });

  it('resolves and executes multi-hop forward state migrations smoothly with dry-run support', async () => {
    const manager = new SdkVersionManager({ currentVersion: '1.0.0' });
    manager.registerMigration<SampleConfig>({
      from: '0.1.0',
      to: '0.2.0',
      description: 'Rename endpoint to rpcUrl',
      up: (s) => ({ schemaVersion: '0.2.0', rpcUrl: s.endpoint, retries: s.retries ?? 3 }),
      down: (s) => ({ schemaVersion: '0.1.0', endpoint: s.rpcUrl, retries: s.retries }),
    });
    manager.registerMigration<SampleConfig>({
      from: '0.2.0',
      to: '1.0.0',
      description: 'Add default timeoutMs',
      up: (s) => ({ ...s, schemaVersion: '1.0.0', timeoutMs: s.timeoutMs ?? 15_000 }),
      down: ({ timeoutMs: _t, ...rest }) => ({ ...rest, schemaVersion: '0.2.0' }),
    });

    const initial: SampleConfig = { schemaVersion: '0.1.0', endpoint: 'https://soroban.stellar.org' };
    const dry = await manager.migrate<SampleConfig>(initial, '0.1.0', '1.0.0', { dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.state).toEqual(initial);
    expect(dry.appliedSteps).toHaveLength(2);

    const live = await manager.migrate<SampleConfig>(initial, '0.1.0', '1.0.0');
    expect(live.direction).toBe('up');
    expect(live.state).toEqual({
      schemaVersion: '1.0.0',
      rpcUrl: 'https://soroban.stellar.org',
      retries: 3,
      timeoutMs: 15_000,
    });
  });

  it('supports downgrade migrations and automatically rolls back prior steps on mid-flight error', async () => {
    const manager = new SdkVersionManager({ currentVersion: '2.0.0' });
    manager.registerMigration<{ count: number; tag: string }>({
      from: '1.0.0',
      to: '1.5.0',
      up: (s) => ({ count: s.count + 10, tag: 'v1.5' }),
      down: (s) => ({ count: s.count - 10, tag: 'v1.0' }),
    });
    manager.registerMigration<{ count: number; tag: string }>({
      from: '1.5.0',
      to: '2.0.0',
      up: () => {
        throw new Error('corrupt state payload');
      },
    });

    const downgraded = await manager.migrate({ count: 15, tag: 'v1.5' }, '1.5.0', '1.0.0');
    expect(downgraded.direction).toBe('down');
    expect(downgraded.state).toEqual({ count: 5, tag: 'v1.0' });

    const original = { count: 5, tag: 'v1.0' };
    await expect(manager.migrate(original, '1.0.0', '2.0.0')).rejects.toMatchObject({
      name: 'SdkVersionMigrationError',
      rolledBack: true,
      failedStep: { from: '1.5.0', to: '2.0.0' },
    });
    expect(original).toEqual({ count: 5, tag: 'v1.0' });
    expect(() => new SdkVersionMigrationError('x')).toBeDefined();
  });

  it('emits deduplicated deprecation warnings for deprecated versions and features', () => {
    const events: SdkDeprecationEvent[] = [];
    const manager = new SdkVersionManager({
      currentVersion: '1.4.0',
      now: () => 50_000,
      onDeprecation: (evt) => events.push(evt),
    });

    manager.deprecateVersion({
      version: '1.1.0',
      deprecatedIn: '1.3.0',
      removeIn: '2.0.0',
      replacement: '1.4.0',
      reason: 'Legacy Horizon fee estimation',
    });
    manager.deprecateFeature({
      feature: 'createLegacyInvoice',
      deprecatedIn: '1.2.0',
      removeIn: '2.0.0',
      replacement: 'createSplitInvoice',
      reason: 'Use Soroban V2 split contract',
    });

    expect(manager.isVersionDeprecated('1.1.0')).toBe(true);
    const compat = manager.checkCompatibility('1.1.0');
    expect(compat.deprecated).toBe(true);
    manager.checkCompatibility('1.1.0');
    manager.recordFeatureUsage('createLegacyInvoice');
    manager.recordFeatureUsage('createLegacyInvoice');

    expect(events).toHaveLength(2);
    expect(events[0]?.notice.target).toBe('1.1.0');
    expect(events[1]?.notice.target).toBe('createLegacyInvoice');
  });

  it('enforces sunset removal deadlines via removeIn version or sunsetAt timestamp', () => {
    let clock = 10_000;
    const manager = new SdkVersionManager({ currentVersion: '2.0.0', now: () => clock });
    manager.deprecateVersion({
      version: '1.0.0',
      deprecatedIn: '1.5.0',
      removeIn: '2.0.0',
      replacement: '2.0.0',
      reason: 'v1 protocol retired',
    });
    manager.deprecateFeature({
      feature: 'v1WebhookSigner',
      deprecatedIn: '1.8.0',
      sunsetAt: 20_000,
      replacement: 'verifyEd25519Webhook',
      reason: 'HMAC-MD5 sunset',
    });

    expect(() => manager.assertVersionSupported('1.0.0')).toThrow(SdkVersionSunsetError);
    expect(manager.checkCompatibility('1.0.0').level).toBe('sunset_removed');

    expect(() => manager.recordFeatureUsage('v1WebhookSigner')).not.toThrow();
    clock = 25_000;
    expect(() => manager.recordFeatureUsage('v1WebhookSigner')).toThrow(SdkVersionSunsetError);
  });
});
