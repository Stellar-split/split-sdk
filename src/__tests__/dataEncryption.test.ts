import { describe, expect, it, vi } from "vitest";
import { DecryptionError, EncryptionError, KeyRotationError, PaymentEncryptor } from "../paymentEncryptor.js";

const key = (value: number) => new Uint8Array(32).fill(value);

describe("sensitive payment data encryption", () => {
  it("encrypts and decrypts payment data including bigint amounts", async () => {
    const encryptor = new PaymentEncryptor().addKey(1, key(1)).setActiveKey(1);
    const data = { amount: 123456789n, payer: "GABC", memo: "private" };
    expect(await encryptor.decrypt(await encryptor.encrypt(data))).toEqual(data);
  });
  it("uses a fresh initialization vector for each encryption", async () => {
    const encryptor = new PaymentEncryptor().addKey(1, key(1)).setActiveKey(1);
    const [a, b] = await Promise.all([encryptor.encrypt({ amount: 1n }), encryptor.encrypt({ amount: 1n })]);
    expect(a.iv).not.toBe(b.iv);
  });
  it("rejects encryption when no active key is configured", async () => {
    await expect(new PaymentEncryptor().encrypt({ amount: 1n })).rejects.toBeInstanceOf(EncryptionError);
  });
  it("rejects invalid key sizes and duplicate versions", () => {
    const encryptor = new PaymentEncryptor();
    expect(() => encryptor.addKey(1, new Uint8Array(8))).toThrow(KeyRotationError);
    encryptor.addKey(1, key(1));
    expect(() => encryptor.addKey(1, key(2))).toThrow(KeyRotationError);
  });
  it("retains retired keys for reading existing envelopes", async () => {
    const encryptor = new PaymentEncryptor().addKey(1, key(1)).setActiveKey(1);
    const envelope = await encryptor.encrypt({ amount: 5n });
    encryptor.retireKey(1);
    expect(await encryptor.decrypt(envelope)).toEqual({ amount: 5n });
  });
  it("rotates keys and re-encrypts existing data under the new key", async () => {
    const encryptor = new PaymentEncryptor().addKey(1, key(1)).setActiveKey(1);
    const original = await encryptor.encrypt({ amount: 7n });
    encryptor.addKey(2, key(2)).setActiveKey(2);
    const rotated = await encryptor.reEncrypt(original);
    expect(rotated.keyVersion).toBe(2);
    expect(await encryptor.decrypt(rotated)).toEqual({ amount: 7n });
  });
  it("rejects tampered authenticated ciphertext", async () => {
    const encryptor = new PaymentEncryptor().addKey(1, key(1)).setActiveKey(1);
    const envelope = await encryptor.encrypt({ amount: 1n });
    await expect(encryptor.decrypt({ ...envelope, ciphertext: `${envelope.ciphertext}AA` })).rejects.toBeInstanceOf(DecryptionError);
  });
  it("emits lifecycle events without exposing payment contents", async () => {
    const encryptor = new PaymentEncryptor().addKey(1, key(1)).setActiveKey(1);
    const encrypted = vi.fn();
    encryptor.on("payload:encrypted", encrypted);
    await encryptor.encrypt({ amount: 987n, memo: "sensitive" });
    expect(encrypted).toHaveBeenCalledWith({ keyVersion: 1 });
    expect(JSON.stringify(encrypted.mock.calls)).not.toContain("sensitive");
  });
});
