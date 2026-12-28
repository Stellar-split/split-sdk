/** Benchmarks for hot, offline paths: `npm run test:bench`. */
import { bench, describe } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { formatAmount, parseAmount } from "../../src/utils";
import { validateAddress } from "../../src/validators/addressValidator";
import { calculateSwapOutput } from "../../src/liquidityPool";

const address = Keypair.random().publicKey();

describe("amounts", () => {
  bench("parseAmount", () => {
    parseAmount("922337203685.4775807");
  });
  bench("formatAmount", () => {
    formatAmount(9_223_372_036_854_775_807n);
  });
  bench("calculateSwapOutput", () => {
    calculateSwapOutput(1_000_000n, 1_000_000_000n, 500_000_000n, 30);
  });
});

describe("validation", () => {
  bench("validateAddress", () => {
    validateAddress(address);
  });
});
