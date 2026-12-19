import { describe, expect, it, vi } from "vitest";
import { MultiSigCoordinator } from "../multiSignature.js";

describe("multi-signature transaction authorization", () => {
  const config = {
    signers: [
      { publicKey: "GONE", weight: 1 },
      { publicKey: "GTWO", weight: 2 },
      { publicKey: "GTHREE", weight: 1 },
    ],
    threshold: 3,
  };

  it("collects authorized signatures and authorizes once accumulated weight reaches threshold", () => {
    const coordinator = new MultiSigCoordinator();
    const session = coordinator.createSession("tx-hash", "tx-xdr", config);
    const events: string[] = [];
    coordinator.onEvent(({ type }) => events.push(type));

    expect(coordinator.addSignature(session.id, "GONE", "sig-one")).toBe(false);
    expect(coordinator.remainingWeightNeeded(session.id)).toBe(2);
    expect(coordinator.addSignature(session.id, "GTWO", "sig-two")).toBe(true);

    expect(coordinator.getSession(session.id)).toMatchObject({ status: "authorized" });
    expect(coordinator.getSession(session.id)?.signatures.map(({ publicKey, weight }) => ({ publicKey, weight })))
      .toEqual([{ publicKey: "GONE", weight: 1 }, { publicKey: "GTWO", weight: 2 }]);
    expect(events).toEqual(["signature:added", "signature:added", "threshold:reached"]);
  });

  it("rejects unauthorized and duplicate signers without changing the session", () => {
    const coordinator = new MultiSigCoordinator();
    const session = coordinator.createSession("tx-hash", "tx-xdr", config);
    coordinator.addSignature(session.id, "GONE", "sig-one");

    expect(() => coordinator.addSignature(session.id, "GUNKNOWN", "sig")).toThrow(/not authorized/);
    expect(() => coordinator.addSignature(session.id, "GONE", "another-sig")).toThrow(/already signed/);
    expect(coordinator.getSession(session.id)?.signatures).toHaveLength(1);
  });

  it("expires sessions and emits the expiry event", () => {
    const coordinator = new MultiSigCoordinator();
    const session = coordinator.createSession("tx-hash", "tx-xdr", config, { expiresAt: Date.now() - 1 });
    const handler = vi.fn();
    coordinator.onEvent(handler);

    expect(() => coordinator.addSignature(session.id, "GONE", "sig")).toThrow(/expired/);
    expect(coordinator.getSession(session.id)?.status).toBe("expired");
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: "session:expired", sessionId: session.id }));
  });

  it("rejects sessions and prevents later signature collection", () => {
    const coordinator = new MultiSigCoordinator();
    const session = coordinator.createSession("tx-hash", "tx-xdr", config);
    coordinator.rejectSession(session.id, "policy denied");

    expect(coordinator.getSession(session.id)?.status).toBe("rejected");
    expect(() => coordinator.addSignature(session.id, "GONE", "sig")).toThrow(/not pending/);
  });

  it("validates empty signers, impossible thresholds, and unknown sessions", () => {
    const coordinator = new MultiSigCoordinator();
    expect(() => coordinator.createSession("h", "x", { signers: [], threshold: 1 })).toThrow(/at least one signer/);
    expect(() => coordinator.createSession("h", "x", { signers: [{ publicKey: "G", weight: 1 }], threshold: 2 })).toThrow(/cannot satisfy/);
    expect(() => coordinator.addSignature("missing", "GONE", "sig")).toThrow(/not found/);
  });
});
