/**
 * Account migration orchestration.
 *
 * Moves account data entries from a source account to a destination account
 * using {@link AccountDataManager}, verifies the destination holds every
 * migrated entry, and can roll the migration back by restoring the source
 * entries and removing the copies from the destination.
 */

import { AccountDataManager } from "./accountDataManager.js";
import type {
  AccountDataManagerConfig,
  DataMigrationEntryResult,
  DataMigrationResult,
} from "./accountDataManager.js";

/** Options controlling an account migration. */
export interface AccountMigrationOptions {
  /** Source account whose data entries are migrated. */
  sourceAccountId: string;
  /** Destination account that receives the migrated entries. */
  destinationAccountId: string;
  /** Secret key used to sign transactions on the source account. */
  sourceSignerSecret: string;
  /** Secret key used to sign transactions on the destination account. */
  destinationSignerSecret: string;
  /** Restrict the migration to these keys; defaults to all source entries. */
  keys?: string[];
  /** Delete migrated entries from the source account after copying. */
  deleteSource?: boolean;
}

/** Result of verifying a migration against the destination account. */
export interface AccountMigrationVerification {
  verified: boolean;
  /** Keys present on the destination with the expected value. */
  matched: string[];
  /** Keys missing from the destination or holding a different value. */
  mismatched: string[];
}

/** Result of a full account migration run. */
export interface AccountMigrationResult extends DataMigrationResult {
  verification: AccountMigrationVerification;
}

/** Snapshot of the source entries taken before migration, used for rollback. */
export interface AccountMigrationSnapshot {
  sourceAccountId: string;
  destinationAccountId: string;
  entries: Record<string, string>;
}

/**
 * Coordinates account migration: transfer, verification, and rollback.
 */
export class AccountMigrationManager {
  private readonly data: AccountDataManager;
  private readonly snapshots = new Map<string, AccountMigrationSnapshot>();

  constructor(config: AccountDataManagerConfig) {
    this.data = new AccountDataManager(config);
  }

  /** Access the underlying data manager (for event subscriptions, etc.). */
  get dataManager(): AccountDataManager {
    return this.data;
  }

  /**
   * Run a migration: snapshot the source entries, transfer them, then verify
   * the destination. The snapshot is retained so {@link rollback} can undo it.
   */
  async migrate(options: AccountMigrationOptions): Promise<AccountMigrationResult> {
    const sourceEntries = await this.data.list(options.sourceAccountId);
    const keys = options.keys ?? Object.keys(sourceEntries);
    const snapshotEntries: Record<string, string> = {};
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(sourceEntries, key)) {
        snapshotEntries[key] = sourceEntries[key]!;
      }
    }

    const result = await this.data.migrateData(options);
    const verification = await this.verify(
      options.destinationAccountId,
      snapshotEntries,
    );

    this.snapshots.set(this.snapshotKey(options.sourceAccountId, options.destinationAccountId), {
      sourceAccountId: options.sourceAccountId,
      destinationAccountId: options.destinationAccountId,
      entries: snapshotEntries,
    });

    return { ...result, verification };
  }

  /**
   * Verify that `destinationAccountId` holds every expected entry with the
   * expected value.
   */
  async verify(
    destinationAccountId: string,
    expected: Record<string, string>,
  ): Promise<AccountMigrationVerification> {
    const actual = await this.data.list(destinationAccountId);
    const matched: string[] = [];
    const mismatched: string[] = [];
    for (const [key, value] of Object.entries(expected)) {
      if (Object.prototype.hasOwnProperty.call(actual, key) && actual[key] === value) {
        matched.push(key);
      } else {
        mismatched.push(key);
      }
    }
    return { verified: mismatched.length === 0, matched, mismatched };
  }

  /**
   * Roll back a previous migration: restore the snapshotted entries on the
   * source account and delete them from the destination account.
   */
  async rollback(
    sourceAccountId: string,
    destinationAccountId: string,
    sourceSignerSecret: string,
    destinationSignerSecret: string,
  ): Promise<DataMigrationEntryResult[]> {
    const key = this.snapshotKey(sourceAccountId, destinationAccountId);
    const snapshot = this.snapshots.get(key);
    if (!snapshot) {
      throw new Error(
        `no migration snapshot for ${sourceAccountId} -> ${destinationAccountId}`,
      );
    }

    const results: DataMigrationEntryResult[] = [];
    for (const [entryKey, value] of Object.entries(snapshot.entries)) {
      try {
        await this.data.set(sourceAccountId, entryKey, value, sourceSignerSecret);
        await this.data.delete(destinationAccountId, entryKey, destinationSignerSecret);
        results.push({ key: entryKey, status: "migrated" });
      } catch (err) {
        results.push({
          key: entryKey,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    this.snapshots.delete(key);
    return results;
  }

  private snapshotKey(sourceAccountId: string, destinationAccountId: string): string {
    return `${sourceAccountId}->${destinationAccountId}`;
  }
}
