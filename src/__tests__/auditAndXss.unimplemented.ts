/**
 * NOT RUN: specs for `../audit` (createAuditLogger, InMemoryAuditStore) and
 * `../xss` (#1337). Neither module was ever committed. Moved out of
 * logging.test.ts so the logging tests can run; rename to *.test.ts once the
 * modules exist.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  AuditLogger,
  AuditAction,
  AuditSeverity,
  InMemoryAuditStore,
  createAuditLogger,
  type AuditRecord,
} from '../audit';
import {
  sanitizeHtml,
  encodeHtml,
  sanitizeValue,
  XssProtectionTracker,
} from '../xss';

describe('audit logging', () => {
  let store: InMemoryAuditStore;

  beforeEach(() => {
    store = new InMemoryAuditStore();
  });

  it('emits structured audit records with actor, action, severity and timestamp', () => {
    const audit = createAuditLogger({ store });
    audit.record({
      action: AuditAction.Login,
      severity: AuditSeverity.Info,
      actor: 'user-1',
      resource: 'session',
      metadata: { ip: '127.0.0.1' },
    });

    const records = store.query();
    expect(records).toHaveLength(1);
    const record = records[0] as AuditRecord;
    expect(record.action).toBe(AuditAction.Login);
    expect(record.severity).toBe(AuditSeverity.Info);
    expect(record.actor).toBe('user-1');
    expect(record.resource).toBe('session');
    expect(record.metadata).toEqual({ ip: '127.0.0.1' });
    expect(typeof record.id).toBe('string');
    expect(typeof record.timestamp).toBe('string');
    expect(Number.isNaN(Date.parse(record.timestamp))).toBe(false);
  });

  it('persists records reliably in the store', () => {
    const audit = new AuditLogger({ store });
    audit.record({ action: AuditAction.Create, severity: AuditSeverity.Info, actor: 'a' });
    audit.record({ action: AuditAction.Update, severity: AuditSeverity.Warn, actor: 'b' });
    audit.record({ action: AuditAction.Delete, severity: AuditSeverity.Critical, actor: 'c' });

    expect(store.size()).toBe(3);
    expect(store.query()).toHaveLength(3);
  });

  it('supports efficient queries by action, severity, actor and time range', () => {
    const audit = createAuditLogger({ store });
    audit.record({ action: AuditAction.Login, severity: AuditSeverity.Info, actor: 'u1' });
    audit.record({ action: AuditAction.Logout, severity: AuditSeverity.Info, actor: 'u1' });
    audit.record({ action: AuditAction.Delete, severity: AuditSeverity.Critical, actor: 'u2' });

    expect(store.query({ action: AuditAction.Login })).toHaveLength(1);
    expect(store.query({ severity: AuditSeverity.Critical })).toHaveLength(1);
    expect(store.query({ actor: 'u1' })).toHaveLength(2);

    const all = store.query();
    const from = all[0].timestamp;
    expect(store.query({ from })).toHaveLength(3);
  });

  it('tracks audits with analytics over persisted records', () => {
    const audit = createAuditLogger({ store });
    audit.record({ action: AuditAction.Login, severity: AuditSeverity.Info, actor: 'u1' });
    audit.record({ action: AuditAction.Login, severity: AuditSeverity.Info, actor: 'u2' });
    audit.record({ action: AuditAction.Delete, severity: AuditSeverity.Critical, actor: 'u1' });

    const analytics = store.analytics();
    expect(analytics.total).toBe(3);
    expect(analytics.byAction[AuditAction.Login]).toBe(2);
    expect(analytics.bySeverity[AuditSeverity.Critical]).toBe(1);
    expect(analytics.byActor['u1']).toBe(2);
  });

  it('clears persisted audit records', () => {
    const audit = createAuditLogger({ store });
    audit.record({ action: AuditAction.Login, severity: AuditSeverity.Info, actor: 'u1' });
    store.clear();
    expect(store.query()).toHaveLength(0);
    expect(store.size()).toBe(0);
  });
});

describe('xss protection', () => {
  it('encodes all HTML special characters', () => {
    expect(encodeHtml('&<>"\'/`=')).toBe(
      '&amp;&lt;&gt;&quot;&#39;&#47;&#96;&#61;',
    );
  });

  it('sanitizes script and event handler payloads', () => {
    expect(sanitizeHtml('<script>alert(1)</script>')).not.toContain('<script>');
    expect(sanitizeHtml('<img src=x onerror=alert(1)>')).not.toContain('onerror');
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript:');
  });

  it('sanitizes nested objects and arrays', () => {
    const input = {
      name: '<b>bold</b>',
      nested: { html: '<script>x</script>', list: ['<i>a</i>', { deep: '<u>b</u>' }] },
    };
    const output = sanitizeValue(input) as typeof input;
    expect(output.name).not.toContain('<b>');
    expect(output.nested.html).not.toContain('<script>');
    expect(output.nested.list[0]).not.toContain('<i>');
    expect((output.nested.list[1] as { deep: string }).deep).not.toContain('<u>');
  });

  it('tracks applied protections', () => {
    const tracker = new XssProtectionTracker();
    tracker.record('sanitize', '<script>');
    tracker.record('encode', '&');
    expect(tracker.count()).toBe(2);
    expect(tracker.getEvents()).toHaveLength(2);
    tracker.clear();
    expect(tracker.count()).toBe(0);
  });
});
