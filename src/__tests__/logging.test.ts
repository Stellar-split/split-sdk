import { describe, it, expect, vi } from 'vitest';
import { Logger, createLogger } from '../logging';

describe('logging system', () => {
  it('creates structured log entries with timestamp, level, message and context', () => {
    const logger = createLogger({ context: { userId: 'u1' } });
    logger.info('hello', { step: 1 });

    const [entry, ...rest] = logger.getAggregator().all();
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({
      level: 'info',
      message: 'hello',
      context: { userId: 'u1' },
      metadata: { step: 1 },
    });
    expect(Number.isNaN(Date.parse(entry!.timestamp))).toBe(false);
  });

  it('enforces log levels by dropping entries below the threshold', () => {
    const logger = createLogger({ minLevel: 'warn' });
    logger.debug('dropped');
    logger.info('dropped');
    logger.warn('kept');
    logger.error('kept');

    expect(logger.getAggregator().all().map((e) => e.message)).toEqual(['kept', 'kept']);
  });

  it('merges bound context and keeps child entries in the parent aggregator', () => {
    const sink = vi.fn();
    const parent = createLogger({ context: { app: 'sdk' }, sink });
    parent.withContext({ requestId: 'req-1' }).info('first');

    expect(parent.getAggregator().all()[0]!.context).toEqual({ app: 'sdk', requestId: 'req-1' });
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it('filters, analyses and clears aggregated entries', () => {
    const logger = new Logger({ minLevel: 'debug' });
    logger.debug('a');
    logger.info('b');
    logger.info('c');
    logger.error('d');
    const aggregator = logger.getAggregator();

    expect(aggregator.filter({ minLevel: 'error' })).toHaveLength(1);
    expect(aggregator.filter({ levels: ['debug'], messageIncludes: 'a' })).toHaveLength(1);
    expect(aggregator.analytics()).toMatchObject({
      total: 4,
      byLevel: { debug: 1, info: 2, warn: 0, error: 1 },
    });

    aggregator.clear();
    expect(aggregator.all()).toHaveLength(0);
  });
});
