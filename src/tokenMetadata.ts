export interface TokenMetadataFields {
  name: string;
  symbol: string;
  decimals: number;
  [key: string]: unknown;
}

interface MetadataRecord {
  fields: TokenMetadataFields;
  version: number;
}

/**
 * A versioned, in-memory token metadata store. Every successful update
 * bumps the record's version, and {@link getHistory} keeps prior versions
 * around so callers can see what changed and when.
 */
export class TokenMetadataStore {
  private readonly records = new Map<string, MetadataRecord>();
  private readonly history = new Map<string, MetadataRecord[]>();

  /** Stores the initial metadata for `asset`. Throws if it already exists. */
  set(asset: string, fields: TokenMetadataFields): MetadataRecord {
    if (this.records.has(asset)) {
      throw new Error(`TokenMetadataStore: metadata for "${asset}" already exists`);
    }
    this.validate(fields);
    const record: MetadataRecord = { fields: { ...fields }, version: 1 };
    this.records.set(asset, record);
    this.history.set(asset, [record]);
    return record;
  }

  private validate(fields: TokenMetadataFields): void {
    if (!fields.name || !fields.symbol) {
      throw new Error('TokenMetadataStore: name and symbol are required');
    }
    if (!Number.isInteger(fields.decimals) || fields.decimals < 0) {
      throw new Error('TokenMetadataStore: decimals must be a non-negative integer');
    }
  }

  /** Returns the current metadata record for `asset`, if any. */
  get(asset: string): MetadataRecord | undefined {
    return this.records.get(asset);
  }

  /** Merges `patch` into `asset`'s existing fields, bumping the version
   * and appending to history. Throws if `asset` has no stored metadata. */
  update(asset: string, patch: Partial<TokenMetadataFields>): MetadataRecord {
    const existing = this.records.get(asset);
    if (!existing) {
      throw new Error(`TokenMetadataStore: no metadata stored for "${asset}"`);
    }
    const fields = { ...existing.fields, ...patch };
    this.validate(fields);
    const record: MetadataRecord = { fields, version: existing.version + 1 };
    this.records.set(asset, record);
    this.history.get(asset)!.push(record);
    return record;
  }

  /** Every historical version of `asset`'s metadata, oldest first. */
  getHistory(asset: string): MetadataRecord[] {
    return [...(this.history.get(asset) ?? [])];
  }

  /** Returns the metadata as it existed at `version`, or `undefined` if
   * that version was never recorded. */
  getVersion(asset: string, version: number): MetadataRecord | undefined {
    return this.history.get(asset)?.find((r) => r.version === version);
  }

  /** Removes all stored metadata and history for `asset`. */
  remove(asset: string): void {
    this.records.delete(asset);
    this.history.delete(asset);
  }
}
