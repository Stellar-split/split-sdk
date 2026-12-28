import { describe, expect, it } from "vitest";
import { SecureKeyStore, MemoryKeyStoreBackend } from "../secureKeyStore.js";

describe("SecureKeyStore key management", () => {
  it("generates a 32-byte master key", () => {
    expect(SecureKeyStore.generateMasterKey()).toHaveLength(32);
  });

  it("derives a stable key from a passphrase and salt", async () => {
    const salt = Buffer.alloc(16, 7);
    const first = await SecureKeyStore.deriveMasterKey("passphrase", salt, 1000);
    const second = await SecureKeyStore.deriveMasterKey("passphrase", salt, 1000);
    expect(first).toEqual(second);
    expect(first).toHaveLength(32);
  });

  it("derives different keys for different salts", async () => {
    const first = await SecureKeyStore.deriveMasterKey("passphrase", Buffer.alloc(16, 1), 1000);
    const second = await SecureKeyStore.deriveMasterKey("passphrase", Buffer.alloc(16, 2), 1000);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
  });

  it("stores encrypted data and retrieves the original secret", async () => {
    const backend = new MemoryKeyStoreBackend();
    const store = new SecureKeyStore({ masterKey: Buffer.alloc(32, 3), backend });
    await store.setSecret("wallet", "S-secret-seed");
    expect(await store.getSecret("wallet")).toBe("S-secret-seed");
    const [record] = await backend.listIds();
    expect(await backend.read(record!)).not.toContain("S-secret-seed");
  });

  it("increments the secret key version on rotation", async () => {
    const store = new SecureKeyStore({ masterKey: Buffer.alloc(32, 4) });
    await store.setSecret("wallet", "old-secret");
    await store.setSecret("wallet", "new-secret");
    expect(await store.getSecret("wallet")).toBe("new-secret");
    expect(await store.getKeyVersion("wallet")).toBe(2);
  });

  it("re-encrypts all records during master key rotation", async () => {
    const store = new SecureKeyStore({ masterKey: Buffer.alloc(32, 5) });
    await store.setSecret("wallet", "wallet-secret");
    await store.setSecret("api", "api-secret");
    await store.rotateMasterKey(Buffer.alloc(32, 6));
    expect(await store.getSecret("wallet")).toBe("wallet-secret");
    expect(await store.getSecret("api")).toBe("api-secret");
  });

  it("rejects reads after destruction", async () => {
    const store = new SecureKeyStore({ masterKey: Buffer.alloc(32, 7) });
    await store.setSecret("wallet", "secret");
    store.destroy();
    await expect(store.getSecret("wallet")).rejects.toThrow();
  });

  it("rejects tampered encrypted records", async () => {
    const backend = new MemoryKeyStoreBackend();
    const store = new SecureKeyStore({ masterKey: Buffer.alloc(32, 8), backend });
    await store.setSecret("wallet", "secret");
    await backend.write("wallet", "{}");
    await expect(store.getSecret("wallet")).rejects.toThrow();
  });
});
