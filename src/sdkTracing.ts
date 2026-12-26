/**
 * Distributed tracing for SDK operations.
 *
 * A {@link SdkTracer} creates traces made of parent/child {@link SdkSpan}s.
 * Every span carries a UUID v4 trace ID, span ID, and a correlation ID that
 * ties together all spans of an operation — and, when supplied by the caller,
 * links the operation to an upstream request. Finished spans are batched and
 * handed to a pluggable {@link SpanExporter} on {@link SdkTracer.flush}.
 */

import { generateTraceId } from "./traceId.js";

/** Lifecycle status of a span: `unset` while active, then `ok` or `error`. */
export type SpanStatus = "unset" | "ok" | "error";

/** Attribute values permitted on a span. */
export type SpanAttributeValue = string | number | boolean;

/** String-keyed span attributes. */
export type SpanAttributes = Record<string, SpanAttributeValue>;

/** Immutable point-in-time view of a span, as handed to exporters. */
export interface SpanRecord {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly correlationId: string;
  readonly name: string;
  readonly startTime: number;
  readonly endTime?: number;
  readonly durationMs?: number;
  readonly status: SpanStatus;
  readonly attributes: Readonly<SpanAttributes>;
  readonly errorMessage?: string;
}

/** Destination for finished spans (collector, console, in-memory buffer). */
export interface SpanExporter {
  /** Receives a batch of finished spans. May be sync or async. */
  export(spans: readonly SpanRecord[]): void | Promise<void>;
}

/** Options applied when creating a root span (a new trace). */
export interface TraceOptions {
  /**
   * Correlation ID to continue, e.g. from an incoming request header.
   * A fresh UUID v4 is generated when omitted.
   */
  correlationId?: string;
  /** Initial attributes for the root span. */
  attributes?: SpanAttributes;
}

/** Options applied when creating a child span. */
export interface SpanOptions {
  /** Initial attributes for the child span. */
  attributes?: SpanAttributes;
}

/** Configuration for a {@link SdkTracer}. */
export interface SdkTracerOptions {
  /**
   * Exporter receiving finished spans on flush. Without one, finished spans
   * are discarded and flushing is a no-op.
   */
  exporter?: SpanExporter;
}

/** Fields assigned by the tracer at span creation. */
interface SpanInit {
  traceId: string;
  spanId: string;
  correlationId: string;
  parentSpanId?: string;
  name: string;
  attributes?: SpanAttributes;
}

/**
 * A single timed operation within a trace. Created via
 * {@link SdkTracer.startTrace}, {@link SdkTracer.startSpan}, or
 * {@link SdkTracer.withTrace} — not constructed directly.
 */
export class SdkSpan {
  readonly traceId: string;
  readonly spanId: string;
  readonly correlationId: string;
  readonly parentSpanId?: string;
  readonly name: string;
  readonly startTime: number;

  private readonly attributes: SpanAttributes;
  private readonly onEnd: (span: SdkSpan) => void;
  private endTime?: number;
  private status: SpanStatus = "unset";
  private errorMessage?: string;

  /** @internal Use the tracer's creation methods instead. */
  constructor(init: SpanInit, onEnd: (span: SdkSpan) => void) {
    this.traceId = init.traceId;
    this.spanId = init.spanId;
    this.correlationId = init.correlationId;
    this.parentSpanId = init.parentSpanId;
    this.name = init.name;
    this.startTime = Date.now();
    this.attributes = { ...init.attributes };
    this.onEnd = onEnd;
  }

  /** Whether {@link end} has been called. */
  get ended(): boolean {
    return this.status !== "unset";
  }

  /**
   * Sets an attribute on the span. No-op once the span has ended.
   * Returns the span for chaining.
   */
  setAttribute(key: string, value: SpanAttributeValue): this {
    if (!this.ended) {
      this.attributes[key] = value;
    }
    return this;
  }

  /**
   * Ends the span, recording its duration and status. Passing an error marks
   * the span as `error` and captures the error message. Idempotent: repeated
   * calls leave the first result untouched.
   */
  end(error?: unknown): void {
    if (this.ended) {
      return;
    }
    this.endTime = Date.now();
    if (error === undefined) {
      this.status = "ok";
    } else {
      this.status = "error";
      this.errorMessage = error instanceof Error ? error.message : String(error);
    }
    this.onEnd(this);
  }

  /** Returns an immutable copy of the span's current state. */
  snapshot(): SpanRecord {
    return {
      traceId: this.traceId,
      spanId: this.spanId,
      parentSpanId: this.parentSpanId,
      correlationId: this.correlationId,
      name: this.name,
      startTime: this.startTime,
      endTime: this.endTime,
      durationMs: this.endTime === undefined ? undefined : this.endTime - this.startTime,
      status: this.status,
      attributes: { ...this.attributes },
      errorMessage: this.errorMessage,
    };
  }
}

/**
 * Creates and tracks traces and spans for SDK operations. Spans end either
 * explicitly via {@link SdkSpan.end} or automatically through
 * {@link withTrace}; finished spans are exported in batches by {@link flush}.
 */
export class SdkTracer {
  private readonly exporter: SpanExporter | null;
  /** Stack of active spans; the top is the current span. */
  private readonly stack: SdkSpan[] = [];
  /** Finished spans awaiting export. */
  private readonly finished: SpanRecord[] = [];

  constructor(options: SdkTracerOptions = {}) {
    this.exporter = options.exporter ?? null;
  }

  /**
   * Starts a new trace with a root span, generating a fresh trace ID and
   * correlation ID unless `options.correlationId` continues an existing one.
   */
  startTrace(name: string, options: TraceOptions = {}): SdkSpan {
    const span = new SdkSpan(
      {
        traceId: generateTraceId(),
        spanId: generateTraceId(),
        correlationId: options.correlationId ?? generateTraceId(),
        name,
        attributes: options.attributes,
      },
      (ended) => this.onSpanEnd(ended),
    );
    this.stack.push(span);
    return span;
  }

  /**
   * Starts a child span within `parent`'s trace, inheriting its trace ID and
   * correlation ID and linking to it via `parentSpanId`.
   */
  startSpan(name: string, parent: SdkSpan, options: SpanOptions = {}): SdkSpan {
    const span = new SdkSpan(
      {
        traceId: parent.traceId,
        spanId: generateTraceId(),
        correlationId: parent.correlationId,
        parentSpanId: parent.spanId,
        name,
        attributes: options.attributes,
      },
      (ended) => this.onSpanEnd(ended),
    );
    this.stack.push(span);
    return span;
  }

  /** The most recently started span that has not ended, or `null`. */
  activeSpan(): SdkSpan | null {
    return this.stack[this.stack.length - 1] ?? null;
  }

  /**
   * Runs `fn` inside a new trace, passing it the root span. Works for sync
   * and async `fn`; the span is always ended — with the thrown error on
   * failure — and the error is rethrown.
   */
  async withTrace<T>(
    name: string,
    fn: (span: SdkSpan) => T | Promise<T>,
    options: TraceOptions = {},
  ): Promise<T> {
    const span = this.startTrace(name, options);
    try {
      const result = await fn(span);
      span.end();
      return result;
    } catch (error) {
      span.end(error);
      throw error;
    }
  }

  /**
   * Exports all finished spans to the configured exporter and clears the
   * buffer. Spans are retained for a later retry when the exporter fails;
   * exporter errors are logged and never propagate to the caller.
   */
  async flush(): Promise<void> {
    if (!this.exporter || this.finished.length === 0) {
      return;
    }
    const batch = this.finished.splice(0, this.finished.length);
    try {
      await this.exporter.export(batch);
    } catch (error) {
      this.finished.unshift(...batch);
      console.error("Span export failed:", error);
    }
  }

  /** Pops the ended span (and any children left open) and buffers its record. */
  private onSpanEnd(span: SdkSpan): void {
    const idx = this.stack.lastIndexOf(span);
    if (idx !== -1) {
      this.stack.length = idx;
    }
    if (this.exporter) {
      this.finished.push(span.snapshot());
    }
  }
}

/** Collects exported spans in memory for inspection and testing. */
export class InMemorySpanExporter implements SpanExporter {
  private readonly collected: SpanRecord[] = [];

  /** Every span received so far, in export order. */
  get spans(): readonly SpanRecord[] {
    return this.collected;
  }

  export(spans: readonly SpanRecord[]): void {
    this.collected.push(...spans);
  }
}

/** Writes each exported span to the console as a JSON line. */
export class ConsoleSpanExporter implements SpanExporter {
  export(spans: readonly SpanRecord[]): void {
    for (const span of spans) {
      console.log(JSON.stringify(span));
    }
  }
}