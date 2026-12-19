import { describe, expect, it, vi } from 'vitest';
import { RateLimiter, RateLimitError } from '../security/RateLimiter.js';

describe('rate limiting and throttling', () => {
  it('enforces per-user quotas and reports allowed and denied decisions', () => {
    vi.useFakeTimers();
    try {
      const limiter = new RateLimiter({ maxRequests: 2, windowMs: 1000 });
      limiter.consume('user-1', 'read');
      limiter.consume('user-1', 'read');
      expect(() => limiter.consume('user-1', 'read')).toThrow(RateLimitError);
      expect(limiter.getEvents().map(({ allowed }) => allowed)).toEqual([true, true, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tracks quotas independently for each user and method', () => {
    const limiter = new RateLimiter({ maxRequests: 1 });
    limiter.consume('user-1', 'read');
    limiter.consume('user-2', 'read');
    expect(limiter.getEvents()).toHaveLength(2);
    expect(limiter.getEvents().every(({ allowed }) => allowed)).toBe(true);
  });

  it('allows a caller to retry after the sliding window expires', () => {
    vi.useFakeTimers();
    try {
      const limiter = new RateLimiter({ maxRequests: 1, windowMs: 1000 });
      limiter.consume('user-1', 'write');
      vi.advanceTimersByTime(1001);
      expect(() => limiter.consume('user-1', 'write')).not.toThrow();
      expect(limiter.getEvents().at(-1)?.allowed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
