import { describe, expect, it } from 'vitest';
import { ErrorAggregator } from '../errorAggregator.js';
import { InvoiceNotFoundError, StellarSplitError } from '../errors.js';

describe('error aggregation analytics (#1269)', () => {
  it('groups failures by error code and tracks affected entities', () => {
    const aggregator = new ErrorAggregator({ strategy: 'code' });
    aggregator.record(new InvoiceNotFoundError('inv-a'), { operation: 'load', accountId: 'GACCOUNT' });
    aggregator.record(new InvoiceNotFoundError('inv-b'), { operation: 'load', accountId: 'GACCOUNT' });
    aggregator.record(new StellarSplitError('RPC unavailable', 'RPC_ERROR'), { operation: 'submit' });

    const groups = aggregator.getGroups();
    const invoiceGroup = groups.find((group) => group.groupKey === 'INVOICE_NOT_FOUND');

    expect(aggregator.totalCount()).toBe(3);
    expect(groups).toHaveLength(2);
    expect(invoiceGroup).toMatchObject({
      count: 2,
      affectedInvoices: ['inv-a', 'inv-b'],
      affectedAccounts: ['GACCOUNT'],
      affectedOperations: ['load'],
    });
  });

  it('filters report queries by time range, minimum count, and group limit', () => {
    const aggregator = new ErrorAggregator({ strategy: 'code' });
    const start = Date.now();
    aggregator.record(new StellarSplitError('RPC unavailable', 'RPC_ERROR'));
    aggregator.record(new StellarSplitError('RPC unavailable again', 'RPC_ERROR'));
    aggregator.record(new StellarSplitError('Invalid input', 'INVALID_INPUT'));

    const report = aggregator.generateReport({ since: start, minCount: 2, limit: 1 });

    expect(report.totalErrors).toBe(2);
    expect(report.uniqueGroups).toBe(1);
    expect(report.groups[0]?.groupKey).toBe('RPC_ERROR');
    expect(report.topErrors[0]).toMatchObject({ groupKey: 'RPC_ERROR', count: 2, percentage: 100 });
  });

  it('exposes useful analytics and serializable report output', () => {
    const aggregator = new ErrorAggregator({ strategy: 'code' });
    for (let i = 0; i < 6; i++) {
      aggregator.record(new StellarSplitError('RPC timeout', 'RPC_TIMEOUT'), { invoiceId: 'inv-repeat' });
    }

    const report = aggregator.generateReport();
    const json = JSON.parse(report.toJSON());

    expect(report.patterns.some((pattern) => pattern.type === 'spike')).toBe(true);
    expect(report.patterns.some((pattern) => pattern.type === 'recurring_entity')).toBe(true);
    expect(report.summary.mostFrequentCode).toBe('RPC_TIMEOUT');
    expect(json.totalErrors).toBe(6);
    expect(report.formatAsMarkdown()).toContain('RPC_TIMEOUT');
  });
});
