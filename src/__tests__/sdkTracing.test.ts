import { describe, it, expect, vi } from 'vitest';
import {
  SdkTracer,
  InMemorySpanExporter,
  ConsoleSpanExporter,
} from '../sdkTracing.js';
import type { SpanExporter, SpanRecord } from '../sdkTracing.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('SdkTracing', () => {
  it('creates traces with unique UUID v4 trace, span, and correlation IDs', () => {
    const tracer = new SdkTracer();
    const first = tracer.startTrace('invoice.pay');
    const second = tracer.startTrace('invoice.pay');

    for (const id of [
      first.traceId,
      first.spanId,
      first.correlationId,
      second.traceId,
      second.spanId,
      second.correlationId,
    ]) {
      expect(id).toMatch(UUID_V4);
    }
    expect(first.traceId).not.toBe(second.traceId);
    expect(first.spanId).not.toBe(second.spanId);
    expect(first.correlationId).not.toBe(second.correlationId);
    expect(first.parentSpanId).toBeUndefined();
    expect(first.name).toBe('invoice.pay');
    expect(first.ended).toBe(false);
    expect(first.snapshot().status).toBe('unset');
  });

  it('links child spans to their parent and tracks the active span', () => {
    const tracer = new SdkTracer();
    const root = tracer.startTrace('batch.pay');
    const child = tracer.startSpan('payment.submit', root);

    expect(child.traceId).toBe(root.traceId);
    expect(child.correlationId).toBe(root.correlationId);
    expect(child.parentSpanId).toBe(root.spanId);
    expect(child.spanId).not.toBe(root.spanId);
    expect(tracer.activeSpan()).toBe(child);

    child.end();
    expect(tracer.activeSpan()).toBe(root);

    root.end();
    expect(tracer.activeSpan()).toBeNull();
  });

  it('records attributes, duration, and ok status on end, ignoring later calls', () => {
    const tracer = new SdkTracer();
    const span = tracer.startTrace('invoice.create', {
      attributes: { network: 'testnet' },
    });
    span
      .setAttribute('invoiceId', 'inv-1')
      .setAttribute('attempts', 2)
      .setAttribute('cached', false);
    span.end();

    const record = span.snapshot();
    expect(span.ended).toBe(true);
    expect(record.status).toBe('ok');
    expect(record.errorMessage).toBeUndefined();
    expect(record.endTime).toBeGreaterThanOrEqual(record.startTime);
    expect(record.durationMs).toBe((record.endTime ?? 0) - record.startTime);
    expect(record.attributes).toEqual({
      network: 'testnet',
      invoiceId: 'inv-1',
      attempts: 2,
      cached: false,
    });

    span.end(new Error('late failure'));
    span.setAttribute('late', true);
    expect(span.snapshot().endTime).toBe(record.endTime);
    expect(span.snapshot().status).toBe('ok');
    expect(span.snapshot().attributes).not.toHaveProperty('late');
  });

  it('marks scoped spans as error and rethrows when the operation fails', async () => {
    const exporter = new InMemorySpanExporter();
    const tracer = new SdkTracer({ exporter });
    const boom = new Error('rpc timeout');

    await expect(
      tracer.withTrace('submit.async', async (span) => {
        span.setAttribute('phase', 'submit');
        throw boom;
      }),
    ).rejects.toBe(boom);
    await expect(
      tracer.withTrace('submit.sync', () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(tracer.activeSpan()).toBeNull();

    await tracer.flush();
    expect(exporter.spans).toHaveLength(2);
    for (const record of exporter.spans) {
      expect(record.status).toBe('error');
      expect(record.errorMessage).toBe('rpc timeout');
      expect(record.endTime).toBeGreaterThanOrEqual(record.startTime);
    }
  });

  it('propagates a supplied correlation ID across every span in the trace', async () => {
    const exporter = new InMemorySpanExporter();
    const tracer = new SdkTracer({ exporter });

    const result = await tracer.withTrace(
      'checkout',
      (span) => {
        const child = tracer.startSpan('charge', span);
        child.end();
        return 42;
      },
      { correlationId: 'corr-from-header' },
    );
    expect(result).toBe(42);
    expect(tracer.activeSpan()).toBeNull();

    await tracer.flush();
    expect(exporter.spans).toHaveLength(2);
    const root = exporter.spans.find((s) => s.name === 'checkout');
    const child = exporter.spans.find((s) => s.name === 'charge');
    expect(root).toBeDefined();
    expect(child).toBeDefined();
    expect(root?.correlationId).toBe('corr-from-header');
    expect(child?.correlationId).toBe('corr-from-header');
    expect(child?.traceId).toBe(root?.traceId);
    expect(child?.parentSpanId).toBe(root?.spanId);
    expect(root?.status).toBe('ok');
    expect(child?.status).toBe('ok');
  });

  it('exports only finished spans on flush and clears the export buffer', async () => {
    const exporter = new InMemorySpanExporter();
    const tracer = new SdkTracer({ exporter });
    const done = tracer.startTrace('done');
    const pending = tracer.startTrace('pending');
    done.end();

    await tracer.flush();
    expect(exporter.spans.map((s) => s.name)).toEqual(['done']);

    await tracer.flush();
    expect(exporter.spans).toHaveLength(1);

    pending.end();
    await tracer.flush();
    expect(exporter.spans.map((s) => s.name)).toEqual(['done', 'pending']);

    const bare = new SdkTracer();
    bare.startTrace('discarded').end();
    await expect(bare.flush()).resolves.toBeUndefined();

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const consoleTracer = new SdkTracer({ exporter: new ConsoleSpanExporter() });
      consoleTracer.startTrace('logged').end();
      await consoleTracer.flush();
      expect(logSpy).toHaveBeenCalledTimes(1);
      const line = logSpy.mock.calls[0]?.[0] as string;
      expect((JSON.parse(line) as SpanRecord).name).toBe('logged');
    } finally {
      logSpy.mockRestore();
    }
  });

  it('retains spans for retry and never throws when the exporter fails', async () => {
    const delivered: SpanRecord[] = [];
    let fail = true;
    const exporter: SpanExporter = {
      export(spans) {
        if (fail) {
          fail = false;
          throw new Error('collector down');
        }
        delivered.push(...spans);
      },
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const tracer = new SdkTracer({ exporter });
      tracer.startTrace('op').end();

      await expect(tracer.flush()).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveLength(0);

      await tracer.flush();
      expect(delivered).toHaveLength(1);
      expect(delivered[0]?.name).toBe('op');

      await tracer.flush();
      expect(delivered).toHaveLength(1);
    } finally {
      errorSpy.mockRestore();
    }
  });
});