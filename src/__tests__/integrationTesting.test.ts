import { afterEach, describe, expect, it } from "vitest";
import { IntegrationTestHarness } from "../testing/harness.js";
import { MockRPCServer } from "../testing/mockServer.js";

describe("integration testing support (#1439)", () => {
  let harness: IntegrationTestHarness | undefined;

  afterEach(async () => {
    await harness?.teardown();
    harness = undefined;
  });

  it("sets up and tears down the integration harness", async () => {
    harness = new IntegrationTestHarness();

    await expect(harness.fundTestWallet("GUNKNOWN", 1n)).rejects.toThrow("not initialized");
    await harness.setup();
    await expect(harness.fundTestWallet("GUNKNOWN", 1n)).rejects.toThrow("Unknown test wallet");

    await expect(harness.fundTestWallet("GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ", 10n)).resolves.toBeUndefined();
  });

  it("simulates contract calls and stores transactions", async () => {
    const server = new MockRPCServer();
    const simulation = await server.simulateTransaction({ operations: [] });
    const sent = await server.sendTransaction({});
    const transaction = await server.getTransaction(sent.hash);

    expect(simulation.result.retval.type).toBe("void");
    expect(sent.status).toBe("PENDING");
    expect(transaction).toMatchObject({ status: "SUCCESS", hash: sent.hash });
  });

  it("reports unknown transaction hashes as not found", async () => {
    const server = new MockRPCServer();

    await expect(server.getTransaction("missing")).resolves.toMatchObject({ status: "NOT_FOUND" });
    await expect(server.getLedgerEntries([])).resolves.toMatchObject({ entries: [] });
  });
});
