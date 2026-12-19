import { describe, expect, it } from 'vitest';
import { AnomalyDetector } from '../anomalyDetector.js';

describe('intrusion detection', () => {
  it('flags high-frequency payment activity as an attack pattern', () => {
    const detector = new AnomalyDetector({ maxPaymentsPerWindow: 3, now: () => 100 });
    for (let i = 0; i < 3; i++) {
      detector.recordPayment({ payer: 'GATTACKER', amount: 2_000_000n, timestamp: 100 });
    }
    expect(detector.getFlags('GATTACKER').map(({ kind }) => kind)).toContain('HIGH_FREQUENCY');
  });

  it('detects repeated small payments and raises a high score alert', () => {
    const detector = new AnomalyDetector({
      smallPaymentCount: 3,
      smallPaymentThreshold: 100n,
      now: () => 100,
    });
    for (let i = 0; i < 3; i++) {
      detector.recordPayment({ payer: 'GPAYER', amount: 50n, timestamp: 100 });
    }
    expect(detector.getFlags('GPAYER').map(({ kind }) => kind)).toContain('SMALL_PAYMENT_SMURFING');
    expect(detector.classifyScore(0.9)).toBe('alert');
    expect(detector.classifyScore(0.2)).toBe('normal');
  });

  it('expires old activity so stale behavior no longer triggers an alert', () => {
    let now = 100;
    const detector = new AnomalyDetector({ windowSeconds: 10, maxPaymentsPerWindow: 2, now: () => now });
    detector.recordPayment({ payer: 'GPAYER', amount: 10n, timestamp: 100 });
    detector.recordPayment({ payer: 'GPAYER', amount: 10n, timestamp: 100 });
    expect(detector.getFlags('GPAYER')).toHaveLength(1);
    now = 111;
    expect(detector.getFlags('GPAYER')).toHaveLength(0);
  });
});
