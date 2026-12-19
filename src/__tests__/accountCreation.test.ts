import { describe, expect, it } from "vitest";
import { OfflineTransactionBuilder } from "../offlineTransaction.js";
import { Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const sourceAddress = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const destination = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBV2";

describe("account creation and initialization", () => {
  it("builds a create account transaction with the requested starting balance", () => {
    const builder = new OfflineTransactionBuilder({
      sourceAddress,
      sequenceNumber: 1,
      networkPassphrase: Networks.TESTNET,
      timebounds: { maxTime: 2_000_000_000 },
    });

    const transaction = builder.addCreateAccount({ destination, startingBalance: "5" }).build();
    const operation = transaction.operations[0];

    expect(operation?.type).toBe("createAccount");
    expect(operation?.destination).toBe(destination);
    expect(operation?.startingBalance).toBe("5");
  });

  it("validates the account state before building an initialized account transaction", () => {
    const builder = new OfflineTransactionBuilder({
      sourceAddress,
      sequenceNumber: 1,
      networkPassphrase: Networks.TESTNET,
      timebounds: { maxTime: 2_000_000_000 },
    });

    expect(() => builder.addCreateAccount({ destination: "invalid", startingBalance: "5" })).toThrow();
    expect(() => builder.addCreateAccount({ destination, startingBalance: "0" })).toThrow();
  });
});
