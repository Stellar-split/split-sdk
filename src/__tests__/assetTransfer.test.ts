import { describe, expect, it, vi } from "vitest";
import { Keypair, StrKey, xdr } from "@stellar/stellar-sdk";
import { Sep41Adapter } from "../sep41Adapter.js";

const token = StrKey.encodeContract(Keypair.random().rawPublicKey());
const sender = Keypair.random().publicKey();
const recipient = Keypair.random().publicKey();

describe("asset transfer", () => {
  it("constructs a SEP-41 transfer operation with sender, recipient, and amount", () => {
    const adapter = new Sep41Adapter(token, {} as never, "Test SDF Network ; September 2015", sender);
    const operation = adapter.transfer(sender, recipient, 42_000_000n);
    expect(operation).toBeInstanceOf(xdr.Operation);
    expect(operation.body().invokeHostFunctionOp().hostFunction().switch().name).toBe("hostFunctionTypeInvokeContract");
  });

  it("encodes transfer amounts as signed 128-bit integers", () => {
    const adapter = new Sep41Adapter(token, {} as never, "Test SDF Network ; September 2015", sender);
    expect(() => adapter.transfer(sender, recipient, 0n)).not.toThrow();
    expect(() => adapter.transfer(sender, recipient, -1n)).not.toThrow();
  });

  it("builds delegated transfer_from operations", () => {
    const adapter = new Sep41Adapter(token, {} as never, "Test SDF Network ; September 2015", sender);
    const operation = adapter.transferFrom(sender, sender, recipient, 9n);
    expect(operation).toBeInstanceOf(xdr.Operation);
  });

  it("returns token balances as bigint from a simulated view response", async () => {
    const server = { simulateTransaction: vi.fn(async () => ({
      result: { retval: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("1234") })) },
    })) };
    const adapter = new Sep41Adapter(token, server as never, "Test SDF Network ; September 2015", sender);
    await expect(adapter.balance(sender)).resolves.toBe(1234n);
  });

  it("rejects an unexpected balance return type", async () => {
    const server = { simulateTransaction: vi.fn(async () => ({ result: { retval: xdr.ScVal.scvVoid() } })) };
    const adapter = new Sep41Adapter(token, server as never, "Test SDF Network ; September 2015", sender);
    await expect(adapter.balance(sender)).rejects.toThrow(/Unexpected return type/);
  });
});
