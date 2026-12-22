import { EventEmitter } from "events";

export type OperationStatus = "pending" | "submitted" | "confirmed" | "failed";

export interface OperationMetric {
  operationId: string;
  type: string;
  status: OperationStatus;
  startedAt: number;
  updatedAt: number;
  durationMs: number | null;
  attempts: number;
  error: string | null;
}

export interface OperationAlert {
  operationId: string;
  type: string;
  reason: "failure" | "slow" | "stuck";
  message: string;
  at: number;
}

export interface OperationMonitoringOptions {
  /** Duration (ms) after which a non-terminal operation is flagged as slow. */
  slowThresholdMs?: number;
  /** Duration (ms) after which a pending operation is flagged as stuck. */
  stuckThresholdMs?: number;
  /** Maximum number of alerts retained in the dashboard. */
  maxAlerts?: number;
}

export interface OperationDashboard {
  total: number;
  byStatus: Record<OperationStatus, number>;
  byType: Record<string, number>;
  successRate: number;
  averageDurationMs: number;
  alerts: OperationAlert[];
  generatedAt: number;
}

const TERMINAL: OperationStatus[] = ["confirmed", "failed"];

/**
 * Tracks Stellar operation lifecycle metrics, status transitions and alerts.
 */
export class OperationMonitor extends EventEmitter {
  private readonly operations = new Map<string, OperationMetric>();
  private readonly alerts: OperationAlert[] = [];
  private readonly slowThresholdMs: number;
  private readonly stuckThresholdMs: number;
  private readonly maxAlerts: number;

  constructor(options: OperationMonitoringOptions = {}) {
    super();
    this.slowThresholdMs = options.slowThresholdMs ?? 30_000;
    this.stuckThresholdMs = options.stuckThresholdMs ?? 120_000;
    this.maxAlerts = options.maxAlerts ?? 100;
  }

  /** Register a new operation and mark it pending. */
  start(operationId: string, type: string, now = Date.now()): OperationMetric {
    const metric: OperationMetric = {
      operationId,
      type,
      status: "pending",
      startedAt: now,
      updatedAt: now,
      durationMs: null,
      attempts: 0,
      error: null,
    };
    this.operations.set(operationId, metric);
    this.emit("status", { ...metric });
    return metric;
  }

  /** Record a status transition for an operation. */
  update(
    operationId: string,
    status: OperationStatus,
    details: { error?: string; now?: number } = {}
  ): OperationMetric | null {
    const metric = this.operations.get(operationId);
    if (!metric) return null;
    const now = details.now ?? Date.now();
    metric.status = status;
    metric.updatedAt = now;
    if (status === "submitted") metric.attempts += 1;
    if (status === "failed") metric.error = details.error ?? "operation failed";
    if (TERMINAL.includes(status)) metric.durationMs = now - metric.startedAt;

    this.emit("status", { ...metric });

    if (status === "failed") {
      this.raiseAlert(metric, "failure", `Operation ${operationId} failed: ${metric.error}`, now);
    } else if (metric.durationMs !== null && metric.durationMs > this.slowThresholdMs) {
      this.raiseAlert(
        metric,
        "slow",
        `Operation ${operationId} took ${metric.durationMs}ms (threshold ${this.slowThresholdMs}ms)`,
        now
      );
    }
    return metric;
  }

  /** Convenience helpers for common transitions. */
  markSubmitted(operationId: string, now = Date.now()): OperationMetric | null {
    return this.update(operationId, "submitted", { now });
  }

  markConfirmed(operationId: string, now = Date.now()): OperationMetric | null {
    return this.update(operationId, "confirmed", { now });
  }

  markFailed(operationId: string, error?: string, now = Date.now()): OperationMetric | null {
    return this.update(operationId, "failed", { error, now });
  }

  /** Scan for operations that have exceeded the stuck threshold. */
  checkStuck(now = Date.now()): OperationAlert[] {
    const raised: OperationAlert[] = [];
    for (const metric of this.operations.values()) {
      if (TERMINAL.includes(metric.status)) continue;
      if (now - metric.startedAt > this.stuckThresholdMs) {
        const alert = this.raiseAlert(
          metric,
          "stuck",
          `Operation ${metric.operationId} has been ${metric.status} for ${now - metric.startedAt}ms`,
          now
        );
        if (alert) raised.push(alert);
      }
    }
    return raised;
  }

  getMetric(operationId: string): OperationMetric | null {
    const metric = this.operations.get(operationId);
    return metric ? { ...metric } : null;
  }

  getMetrics(): OperationMetric[] {
    return [...this.operations.values()].map((m) => ({ ...m }));
  }

  getAlerts(): OperationAlert[] {
    return [...this.alerts];
  }

  /** Build a dashboard snapshot of current metrics and alerts. */
  getDashboard(now = Date.now()): OperationDashboard {
    const byStatus: Record<OperationStatus, number> = {
      pending: 0,
      submitted: 0,
      confirmed: 0,
      failed: 0,
    };
    const byType: Record<string, number> = {};
    let durationSum = 0;
    let durationCount = 0;

    for (const metric of this.operations.values()) {
      byStatus[metric.status] += 1;
      byType[metric.type] = (byType[metric.type] ?? 0) + 1;
      if (metric.durationMs !== null) {
        durationSum += metric.durationMs;
        durationCount += 1;
      }
    }

    const terminal = byStatus.confirmed + byStatus.failed;
    return {
      total: this.operations.size,
      byStatus,
      byType,
      successRate: terminal === 0 ? 0 : byStatus.confirmed / terminal,
      averageDurationMs: durationCount === 0 ? 0 : durationSum / durationCount,
      alerts: this.getAlerts(),
      generatedAt: now,
    };
  }

  private raiseAlert(
    metric: OperationMetric,
    reason: OperationAlert["reason"],
    message: string,
    at: number
  ): OperationAlert | null {
    const duplicate = this.alerts.some(
      (a) => a.operationId === metric.operationId && a.reason === reason
    );
    if (duplicate) return null;
    const alert: OperationAlert = {
      operationId: metric.operationId,
      type: metric.type,
      reason,
      message,
      at,
    };
    this.alerts.push(alert);
    if (this.alerts.length > this.maxAlerts) this.alerts.shift();
    this.emit("alert", alert);
    return alert;
  }
}

export const defaultOperationMonitor = new OperationMonitor();
