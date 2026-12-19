import { describe, expect, it } from "vitest";
import { RpcLoadBalancer } from "../rpc/RpcLoadBalancer";

describe("network connection management", () => {
  it("quarantines an unhealthy endpoint and selects a fallback", () => {
    const balancer = new RpcLoadBalancer([{ url: "https://primary" }, { url: "https://fallback" }], {
      serverFactory: () => ({ getHealth: async () => ({ status: "healthy" }) }),
    });
    balancer.recordResult("https://primary", { success: false, latencyMs: 1 });
    balancer.recordResult("https://primary", { success: false, latencyMs: 1 });
    balancer.recordResult("https://primary", { success: false, latencyMs: 1 });
    expect(balancer.selectEndpoint().url).toBe("https://fallback");
    balancer.stop();
  });
});
