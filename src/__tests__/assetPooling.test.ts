import { describe, expect, it } from "vitest";
import { LiquidityPoolClient, calculateSwapOutput, type LiquidityPool } from "../liquidityPool.js";

const pool: LiquidityPool = {
  id: "xlm-usdc",
  fee: 30,
  assetA: { code: "XLM", amount: 1_000_000_000n },
  assetB: { code: "USDC", issuer: "GISSUER", amount: 2_000_000_000n },
  totalShares: 1_000_000_000n,
  lastUpdatedLedger: 100,
};

describe("asset pooling", () => {
  it("creates and retrieves a registered pool", () => {
    const client = new LiquidityPoolClient();
    client.registerPool(pool);
    expect(client.getPool("xlm-usdc")).toBe(pool);
    expect(client.listPoolIds()).toContain("xlm-usdc");
  });

  it("estimates a swap with fee and output asset details", () => {
    const client = new LiquidityPoolClient();
    client.registerPool(pool);
    const estimate = client.estimateSwap("xlm-usdc", "A", 10_000_000n);
    expect(estimate.inputAsset).toBe("XLM");
    expect(estimate.outputAsset).toBe("USDC");
    expect(estimate.outputAmount).toBe(calculateSwapOutput(10_000_000n, pool.assetA.amount, pool.assetB.amount, pool.fee));
    expect(estimate.fee).toBe(30_000n);
  });

  it("issues proportional liquidity shares and returns proportional withdrawals", () => {
    const client = new LiquidityPoolClient();
    client.registerPool(pool);
    expect(client.simulateDeposit("xlm-usdc", 100_000_000n, 200_000_000n)).toEqual({
      poolId: "xlm-usdc", sharesIssued: 100_000_000n, depositedA: 100_000_000n, depositedB: 200_000_000n,
    });
    expect(client.simulateWithdraw("xlm-usdc", 100_000_000n)).toEqual({
      poolId: "xlm-usdc", sharesRedeemed: 100_000_000n, receivedA: 100_000_000n, receivedB: 200_000_000n,
    });
  });

  it("rejects missing pools, invalid deposits and excessive withdrawals", () => {
    const client = new LiquidityPoolClient();
    expect(() => client.estimateSwap("missing", "A", 1n)).toThrow(/not found/);
    client.registerPool(pool);
    expect(() => client.simulateDeposit("xlm-usdc", 0n, 1n)).toThrow(/positive/);
    expect(() => client.simulateWithdraw("xlm-usdc", pool.totalShares + 1n)).toThrow(/exceed/);
  });
});
