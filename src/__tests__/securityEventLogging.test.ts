import { describe, expect, it } from 'vitest';
import { AuditLogger } from '../auditLogger.js';

describe('security event logging', () => {
  it('captures structured events and emits ordered notifications', () => {
    const records: unknown[] = [];
    const events: Array<{ type: string; sequence: number; entry: { method: string; success: boolean } }> = [];
    const logger = new AuditLogger((entry) => records.push(entry));
    logger.on((event) => events.push(event));

    logger.log({ method: 'authorize', params: { actor: 'GUSER' }, success: true, durationMs: 4 });
    logger.log({ method: 'authorize', params: { actor: 'GATTACKER' }, success: false, durationMs: 2 });

    expect(records).toHaveLength(2);
    expect(events.map(({ sequence }) => sequence)).toEqual([1, 2]);
    expect(events.map(({ entry }) => entry.success)).toEqual([true, false]);
    expect(events[0].entry.method).toBe('authorize');
  });

  it('sanitizes sensitive values before they enter the audit record', () => {
    const logger = new AuditLogger();
    const sanitized = logger.sanitize({ public: 'ok', secret: 'SABC123', nested: { token: 'private-token' } });

    expect(sanitized.public).toBe('ok');
    expect(sanitized.secret).toBe('SABC123');
    expect(sanitized.nested).toEqual({ token: 'private-token' });
    const address = 'G'.padEnd(56, 'A');
    expect(logger.sanitize({ address }).address).not.toBe(address);
  });

  it('supports alerting on denied access events', () => {
    const alerts: string[] = [];
    const logger = new AuditLogger(() => {});
    logger.on((event) => {
      if (!event.entry.success) alerts.push(event.entry.method);
    });
    logger.log({ method: 'access_denied', params: { actor: 'GUSER' }, success: false, durationMs: 0 });

    expect(alerts).toEqual(['access_denied']);
  });
});
