import {
  SdkCircuitBreaker,
  SdkCircuitNotification,
  SdkCircuitOpenError,
} from '../sdkCircuitBreaker';

function createClock(startAt = 1_000) {
  let current = startAt;
  return { now: () => current, advance: (ms: number) => (current += ms) };
}

describe('SdkCircuitBreaker', () => {
  it('executes operations normally while closed and tracks success/failure metrics accurately', async () => {
    const clock = createClock();
    const breaker = new SdkCircuitBreaker({ failureThreshold: 3, recoveryTimeoutMs: 5_000, now: clock.now });

    const value = await breaker.execute(async () => 42);
    expect(value).toBe(42);

    await expect(breaker.execute(async () => { throw new Error('rpc down'); })).rejects.toThrow('rpc down');
    const statsAfterFail = breaker.getStats();
    expect(statsAfterFail.state).toBe('closed');
    expect(statsAfterFail.totalSuccesses).toBe(1);
    expect(statsAfterFail.totalFailures).toBe(1);
    expect(statsAfterFail.consecutiveFailures).toBe(1);

    expect(breaker.executeSync(() => 'recovered')).toBe('recovered');
    expect(breaker.getStats().consecutiveFailures).toBe(0);
    expect(breaker.getStats().totalSuccesses).toBe(2);
  });

  it('trips open once consecutive failures reach failureThreshold and rejects calls with SdkCircuitOpenError', async () => {
    const clock = createClock();
    const breaker = new SdkCircuitBreaker({ failureThreshold: 2, recoveryTimeoutMs: 1_000, now: clock.now });

    await expect(breaker.execute(async () => { throw new Error('fail-1'); })).rejects.toThrow('fail-1');
    expect(breaker.getState()).toBe('closed');

    await expect(breaker.execute(async () => { throw new Error('fail-2'); })).rejects.toThrow('fail-2');
    expect(breaker.getState()).toBe('open');
    expect(breaker.canExecute()).toBe(false);

    clock.advance(250);
    await expect(breaker.execute(async () => 'blocked')).rejects.toMatchObject({
      name: 'SdkCircuitOpenError',
      retryAfterMs: 750,
    });
    expect(breaker.getStats().rejectedCalls).toBe(1);
  });

  it('ignores non-tripping errors via shouldTrip and expires stale failures outside failureWindowMs', () => {
    const clock = createClock();
    const breaker = new SdkCircuitBreaker({
      failureThreshold: 2,
      recoveryTimeoutMs: 1_000,
      failureWindowMs: 500,
      shouldTrip: (err) => !(err instanceof TypeError),
      now: clock.now,
    });

    expect(() => breaker.executeSync(() => { throw new TypeError('bad input'); })).toThrow(TypeError);
    expect(breaker.getStats().consecutiveFailures).toBe(0);

    expect(() => breaker.executeSync(() => { throw new Error('timeout-1'); })).toThrow('timeout-1');
    expect(breaker.getStats().consecutiveFailures).toBe(1);

    clock.advance(600);
    expect(() => breaker.executeSync(() => { throw new Error('timeout-2'); })).toThrow('timeout-2');
    expect(breaker.getState()).toBe('closed');
    expect(breaker.getStats().consecutiveFailures).toBe(1);
  });

  it('automatically transitions to half-open after recoveryTimeoutMs and closes after probe success', async () => {
    const clock = createClock();
    const breaker = new SdkCircuitBreaker({
      failureThreshold: 1,
      recoveryTimeoutMs: 2_000,
      halfOpenSuccessThreshold: 2,
      now: clock.now,
    });

    expect(() => breaker.executeSync(() => { throw new Error('boom'); })).toThrow('boom');
    expect(breaker.getState()).toBe('open');

    clock.advance(2_000);
    expect(breaker.getState()).toBe('half-open');

    let releaseProbe!: () => void;
    const probe1 = breaker.execute(() => new Promise<string>((res) => { releaseProbe = () => res('probe-1'); }));
    await expect(breaker.execute(async () => 'concurrent')).rejects.toThrow(SdkCircuitOpenError);
    releaseProbe();
    expect(await probe1).toBe('probe-1');
    expect(breaker.getState()).toBe('half-open');

    expect(await breaker.execute(async () => 'probe-2')).toBe('probe-2');
    expect(breaker.getState()).toBe('closed');
    expect(breaker.getStats().consecutiveFailures).toBe(0);
  });

  it('re-opens immediately and resets cooldown when a half-open recovery probe fails', () => {
    const clock = createClock();
    const breaker = new SdkCircuitBreaker({ failureThreshold: 1, recoveryTimeoutMs: 1_500, now: clock.now });

    expect(() => breaker.executeSync(() => { throw new Error('trip'); })).toThrow('trip');
    clock.advance(1_500);
    expect(breaker.getState()).toBe('half-open');

    expect(() => breaker.executeSync(() => { throw new Error('probe-fail'); })).toThrow('probe-fail');
    expect(breaker.getState()).toBe('open');
    expect(breaker.getStats().retryAfterMs).toBe(1_500);
  });

  it('emits lifecycle notifications for state transitions, rejections, and recovery with listener isolation', () => {
    const clock = createClock();
    const events: SdkCircuitNotification[] = [];
    const breaker = new SdkCircuitBreaker({
      failureThreshold: 1,
      recoveryTimeoutMs: 1_000,
      now: clock.now,
      onNotify: () => { throw new Error('bad subscriber'); },
    });
    const unsubscribe = breaker.subscribe((evt) => events.push(evt));

    expect(() => breaker.executeSync(() => { throw new Error('down'); })).toThrow('down');
    expect(() => breaker.executeSync(() => 'blocked')).toThrow(SdkCircuitOpenError);
    clock.advance(1_000);
    expect(breaker.executeSync(() => 'healthy')).toBe('healthy');

    expect(events.map((e) => e.type)).toEqual([
      'failure_recorded',
      'state_change',
      'call_rejected',
      'state_change',
      'state_change',
      'recovery_succeeded',
    ]);
    unsubscribe();
    breaker.recordSuccess();
    expect(events).toHaveLength(6);
  });

  it('isolates circuit state per key and supports targeted or full manual reset', () => {
    const breaker = new SdkCircuitBreaker({ failureThreshold: 1, recoveryTimeoutMs: 5_000 });

    breaker.recordFailure(new Error('rpc-a'), 'horizon');
    breaker.recordFailure(new Error('rpc-b'), 'soroban');
    expect(breaker.getState('horizon')).toBe('open');
    expect(breaker.getState('soroban')).toBe('open');
    expect(breaker.getState('payments')).toBe('closed');

    breaker.reset('horizon');
    expect(breaker.getState('horizon')).toBe('closed');
    expect(breaker.getState('soroban')).toBe('open');

    breaker.reset();
    expect(breaker.getState('soroban')).toBe('closed');
  });
});
