/**
 * Transaction Signing (issue #1484)
 *
 * Provides signing methods, key management, signature verification and
 * multi-signature support on top of the pluggable {@link Signer} contract.
 */

import { Keypair } from "@stellar/stellar-sdk";
import type { Signer } from "./signing/signer.js";

export interface SigningKey {
  /** Stable identifier for the key. */
  id: string;
  /** Stellar G... public key. */
  publicKey: string;
  /** Signing weight used for multi-signature thresholds (default: 1). */
  weight?: number;
  /** Backend that produces the raw 64-byte ed25519 signature. */
  signer: Signer;
}

export interface SignatureRecord {
  keyId: string;
  publicKey: string;
  signature: Buffer;
  weight: number;
}

export interface MultiSigPolicy {
  /** Combined weight required to authorize the transaction. */
  threshold: number;
}

export class SigningKeyNotFoundError extends Error {
  constructor(public readonly keyId: string) {
    super(`Signing key "${keyId}" not found`);
    this.name = "SigningKeyNotFoundError";
  }
}

export class SignatureVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SignatureVerificationError";
  }
}

export class ThresholdNotMetError extends Error {
  constructor(public readonly accumulated: number, public readonly threshold: number) {
    super(`Accumulated weight ${accumulated} does not meet threshold ${threshold}`);
    this.name = "ThresholdNotMetError";
  }
}

/**
 * Verifies a raw ed25519 signature over a 32-byte transaction hash against a
 * Stellar public key. Returns false for malformed inputs rather than throwing.
 */
export function verifySignature(
  txHash: Buffer,
  signature: Buffer,
  publicKey: string,
): boolean {
  if (!Buffer.isBuffer(txHash) || txHash.length !== 32) return false;
  if (!Buffer.isBuffer(signature) || signature.length !== 64) return false;
  try {
    const keypair = Keypair.fromPublicKey(publicKey);
    return keypair.verify(txHash, signature);
  } catch {
    return false;
  }
}

/**
 * Manages signing keys and performs single- and multi-signature signing with
 * verification. Keys are held only as {@link Signer} backends; secret material
 * never leaves the backend.
 */
export class TransactionSigner {
  private readonly keys = new Map<string, SigningKey>();

  addKey(key: SigningKey): void {
    this.keys.set(key.id, key);
  }

  removeKey(keyId: string): boolean {
    return this.keys.delete(keyId);
  }

  getKey(keyId: string): SigningKey | undefined {
    return this.keys.get(keyId);
  }

  hasKey(keyId: string): boolean {
    return this.keys.has(keyId);
  }

  listKeyIds(): string[] {
    return [...this.keys.keys()];
  }

  get size(): number {
    return this.keys.size;
  }

  /** Remove all keys from the store. */
  clear(): void {
    this.keys.clear();
  }

  /**
   * Sign a transaction hash with a single key and verify the produced
   * signature before returning it.
   */
  async sign(txHash: Buffer, keyId: string): Promise<Buffer> {
    const key = this.keys.get(keyId);
    if (!key) throw new SigningKeyNotFoundError(keyId);

    const signature = await key.signer.sign(txHash);
    if (!verifySignature(txHash, signature, key.publicKey)) {
      throw new SignatureVerificationError(
        `Signature produced by key "${keyId}" failed verification`,
      );
    }
    return signature;
  }

  /**
   * Collect signatures from the given keys until the policy threshold is met.
   * Every signature is verified before being counted toward the threshold.
   */
  async signMultiSig(
    txHash: Buffer,
    keyIds: string[],
    policy: MultiSigPolicy,
  ): Promise<SignatureRecord[]> {
    if (policy.threshold <= 0) {
      throw new Error("Threshold must be positive");
    }

    const records: SignatureRecord[] = [];
    let accumulated = 0;

    for (const keyId of keyIds) {
      const key = this.keys.get(keyId);
      if (!key) throw new SigningKeyNotFoundError(keyId);

      const signature = await key.signer.sign(txHash);
      if (!verifySignature(txHash, signature, key.publicKey)) {
        throw new SignatureVerificationError(
          `Signature produced by key "${keyId}" failed verification`,
        );
      }

      const weight = key.weight ?? 1;
      records.push({ keyId, publicKey: key.publicKey, signature, weight });
      accumulated += weight;

      if (accumulated >= policy.threshold) return records;
    }

    throw new ThresholdNotMetError(accumulated, policy.threshold);
  }

  /**
   * Verify a set of collected signatures against a transaction hash and
   * multi-signature policy. Returns true only when every signature is valid
   * and the combined weight meets the threshold.
   */
  verifyMultiSig(
    txHash: Buffer,
    signatures: SignatureRecord[],
    policy: MultiSigPolicy,
  ): boolean {
    let accumulated = 0;
    for (const record of signatures) {
      if (!verifySignature(txHash, record.signature, record.publicKey)) {
        return false;
      }
      accumulated += record.weight;
    }
    return accumulated >= policy.threshold;
  }
}
