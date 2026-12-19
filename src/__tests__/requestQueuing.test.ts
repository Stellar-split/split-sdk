import { describe, expect, it } from "vitest";
import { RequestQueue } from "../requestQueue";

describe("request queuing and rate limits", () => {
  it("limits concurrency and dispatches high priority requests first", async () => {
    const queue = new RequestQueue(1);
    const order: string[] = [];
    let release!: () => void;
    const blocker = queue.enqueue(() => new Promise<void>((resolve) => { release = resolve; }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const normal = queue.enqueue(async () => { order.push("normal"); });
    const high = queue.enqueue(async () => { order.push("high"); }, "high");
    release();
    await Promise.all([blocker, normal, high]);
    expect(order).toEqual(["high", "normal"]);
  });
});
