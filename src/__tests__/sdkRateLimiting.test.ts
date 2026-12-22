import { SdkRateLimiter, RateLimitExceededError } from '../sdkRateLimiting';

function clock(startAt = 0) {
  let current = startAt;
  return { now: () => current, advance: (ms: number) => (current += ms) };
}

describe('SdkRateLimiter', () => {
  it('allows calls up to the limit', () => {
    const limiter = new SdkRateLimiter({ maxCalls: 2, windowMs: 1000 });
    expect(limiter.tryAcquire('k')).toBe(true);
    expect(limiter.tryAcquire('k')).toBe(true);
    expect(limiter.tryAcquire('k')).toBe(false);
  });

  it('tracks separate windows per key', () => {
    const limiter = new SdkRateLimiter({ maxCalls: 1, windowMs: 1000 });
    expect(limiter.tryAcquire('a')).toBe(true);
    expect(limiter.tryAcquire('b')).toBe(true);
    expect(limiter.tryAcquire('a')).toBe(false);
  });

  it('resets after the window elapses', () => {
    const c = clock();
    const limiter = new SdkRateLimiter({ maxCalls: 1, windowMs: 1000, now: c.now });
    expect(limiter.tryAcquire('k')).toBe(true);
    expect(limiter.tryAcquire('k')).toBe(false);
    c.advance(1000);
    expect(limiter.tryAcquire('k')).toBe(true);
  });

  it('remaining() reflects consumed calls', () => {
    const limiter = new SdkRateLimiter({ maxCalls: 3, windowMs: 1000 });
    expect(limiter.remaining('k')).toBe(3);
    limiter.tryAcquire('k');
    expect(limiter.remaining('k')).toBe(2);
  });

  it('resetInMs() counts down within the window', () => {
    const c = clock();
    const limiter = new SdkRateLimiter({ maxCalls: 1, windowMs: 1000, now: c.now });
    limiter.tryAcquire('k');
    c.advance(400);
    expect(limiter.resetInMs('k')).toBe(600);
  });

  it('throttle() runs fn when under the limit', () => {
    const limiter = new SdkRateLimiter({ maxCalls: 1, windowMs: 1000 });
    expect(limiter.throttle('k', () => 'ran')).toBe('ran');
  });

  it('throttle() throws RateLimitExceededError once exhausted', () => {
    const limiter = new SdkRateLimiter({ maxCalls: 1, windowMs: 1000 });
    limiter.throttle('k', () => 'ran');
    expect(() => limiter.throttle('k', () => 'again')).toThrow(RateLimitExceededError);
  });

  it('reset() clears tracked state for a key', () => {
    const limiter = new SdkRateLimiter({ maxCalls: 1, windowMs: 1000 });
    limiter.tryAcquire('k');
    expect(limiter.tryAcquire('k')).toBe(false);
    limiter.reset('k');
    expect(limiter.tryAcquire('k')).toBe(true);
  });
});
