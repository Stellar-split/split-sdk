import { afterEach, describe, expect, it, vi } from "vitest";
import { Asset, Horizon } from "@stellar/stellar-sdk";
import { PathNotFoundError } from "../errors.js";
import { PathRouter } from "../pathRouter.js";

const native = Asset.native();
const usd = new Asset("USD", "GISSUER");
const record = (source: string, destination: string, path: unknown[] = []) => ({
  source_amount: source,
  destination_amount: destination,
  path,
});

describe("payment path finding", () => {
  afterEach(() => vi.restoreAllMocks());

  it("discovers and selects the strict-send route with the greatest destination amount", async () => {
    vi.spyOn(Horizon.Server.prototype, "strictSendPaths").mockReturnValue({
      call: vi.fn().mockResolvedValue({ records: [record("100", "190"), record("100", "205")] }),
    } as any);
    const router = new PathRouter("https://horizon-testnet.stellar.org");

    const result = await router.findStrictSendPath({ sourceAsset: native, sourceAmount: 100n, destinationAsset: usd });
    expect(result).toMatchObject({ sourceAmount: 100n, destinationAmount: 205n });
  });

  it("selects the strict-receive route requiring the least source amount", async () => {
    vi.spyOn(Horizon.Server.prototype, "strictReceivePaths").mockReturnValue({
      call: vi.fn().mockResolvedValue({ records: [record("125", "200"), record("105", "200")] }),
    } as any);
    const router = new PathRouter("https://horizon-testnet.stellar.org");

    const result = await router.findStrictReceivePath(native, 200n, usd);
    expect(result).toMatchObject({ sourceAmount: 105n, destinationAmount: 200n });
  });

  it("retries with the configured fallback amount when the primary path is unavailable", async () => {
    const call = vi.fn()
      .mockResolvedValueOnce({ records: [] })
      .mockResolvedValueOnce({ records: [record("110", "205")] });
    vi.spyOn(Horizon.Server.prototype, "strictSendPaths").mockReturnValue({ call } as any);
    const router = new PathRouter("https://horizon-testnet.stellar.org");

    const result = await router.findPath({ sourceAsset: native, destinationAsset: usd, threshold: 100n, fallbackSlippagePct: 10 });
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[1]?.[0]).toBe("110");
    expect(result).toMatchObject({ sourceAmount: 110n, usedFallback: true });
  });

  it("raises PathNotFoundError when no route exists", async () => {
    vi.spyOn(Horizon.Server.prototype, "strictSendPaths").mockReturnValue({
      call: vi.fn().mockResolvedValue({ records: [] }),
    } as any);
    const router = new PathRouter("https://horizon-testnet.stellar.org");

    await expect(router.findStrictSendPath({ sourceAsset: native, sourceAmount: 100n, destinationAsset: usd }))
      .rejects.toBeInstanceOf(PathNotFoundError);
  });

  it("builds both Stellar path payment operation variants", () => {
    const router = new PathRouter("https://horizon-testnet.stellar.org");
    const send = router.buildPathPaymentStrictSend(native, "10", "GDEST", usd, "9", []);
    const receive = router.buildPathPaymentStrictReceive(native, "11", "GDEST", usd, "10", []);

    expect(send.type).toBe("pathPaymentStrictSend");
    expect(receive.type).toBe("pathPaymentStrictReceive");
  });
});
