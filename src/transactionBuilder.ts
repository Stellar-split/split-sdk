import { EventEmitter } from 'node:events';
import type { TransactionEvent, TransactionEventType } from './events/types.js';

export interface TransactionStepResult {
  success: boolean;
  error?: string;
  details?: Record<string, unknown>;
}

export interface TransactionBuilderOptions {
  emitter?: EventEmitter;
  payer?: string;
}

export interface TransactionOperation {
  type: string;
  invoiceId?: string;
  amount?: bigint;
  asset?: string;
  text?: string;
  [key: string]: unknown;
}

export interface BuiltTransaction {
  payer?: string;
  operations: TransactionOperation[];
}

export type TransactionBuilderEventType = 'add' | 'build' | 'complete';

export interface TransactionBuilderEvent {
  type: TransactionBuilderEventType;
  operationCount: number;
  transaction?: BuiltTransaction;
}

export class TransactionBuilder {
  private emitter?: EventEmitter;
  private transactionId: string;
  private step: TransactionEventType = 'created';
  private payer?: string;
  private operations: TransactionOperation[] = [];
  private listeners: Array<(event: TransactionBuilderEvent) => void> = [];

  constructor(options: TransactionBuilderOptions = {}) {
    this.emitter = options.emitter;
    this.payer = options.payer;
    this.transactionId = this.generateTransactionId();
  }

  private notify(event: TransactionBuilderEvent): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }

  on(listener: (event: TransactionBuilderEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  addOperation(operation: TransactionOperation): this {
    if (!operation || typeof operation.type !== 'string' || operation.type.length === 0) {
      throw new Error('Operation must include a non-empty type');
    }
    this.operations.push(operation);
    this.notify({ type: 'add', operationCount: this.operations.length });
    return this;
  }

  addOperations(operations: TransactionOperation[]): this {
    for (const operation of operations) {
      this.addOperation(operation);
    }
    return this;
  }

  getOperations(): TransactionOperation[] {
    return [...this.operations];
  }

  build(): BuiltTransaction {
    if (this.operations.length === 0) {
      throw new Error('Cannot build a transaction with no operations');
    }
    const transaction: BuiltTransaction = {
      payer: this.payer,
      operations: [...this.operations],
    };
    this.notify({ type: 'build', operationCount: this.operations.length, transaction });
    return transaction;
  }

  complete(transaction?: BuiltTransaction): this {
    const tx = transaction ?? { payer: this.payer, operations: [...this.operations] };
    this.notify({ type: 'complete', operationCount: tx.operations.length, transaction: tx });
    return this;
  }

  private generateTransactionId(): string {
    return `tx_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  private emit(
    type: TransactionEventType,
    result?: TransactionStepResult,
    details?: Record<string, unknown>,
  ): void {
    this.step = type;
    if (!this.emitter) {
      return;
    }
    const event: TransactionEvent = {
      type,
      transactionId: this.transactionId,
      timestamp: Date.now(),
      success: result ? result.success : true,
      error: result && result.error ? result.error : undefined,
      details: { ...(details || {}), ...(result && result.details ? result.details : {}) },
    };
    this.emitter.emit('transaction', event);
  }

  getTransactionId(): string {
    return this.transactionId;
  }

  getCurrentStep(): TransactionEventType {
    return this.step;
  }

  create(details?: Record<string, unknown>): this {
    this.emit('created', { success: true }, details);
    return this;
  }

  simulate(result?: TransactionStepResult, details?: Record<string, unknown>): this {
    this.emit('simulated', result || { success: true }, details);
    return this;
  }

  sign(result?: TransactionStepResult, details?: Record<string, unknown>): this {
    this.emit('signed', result || { success: true }, details);
    return this;
  }

  submit(result?: TransactionStepResult, details?: Record<string, unknown>): this {
    this.emit('submitted', result || { success: true }, details);
    return this;
  }

  confirm(result?: TransactionStepResult, details?: Record<string, unknown>): this {
    this.emit('confirmed', result || { success: true }, details);
    return this;
  }

  fail(error: string, details?: Record<string, unknown>): this {
    this.emit('error', { success: false, error }, details);
    return this;
  }
}
