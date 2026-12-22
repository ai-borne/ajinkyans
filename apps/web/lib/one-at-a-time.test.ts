import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { oneAtATime } from "./one-at-a-time.ts";

describe("doing one thing at a time", () => {
  it("starts each call only when the one before it has ended, in the order they were asked", async () => {
    let running = 0;
    let most = 0;
    const order: number[] = [];
    const task = oneAtATime(async (n: number) => {
      running += 1;
      most = Math.max(most, running);
      order.push(n);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
      return n * 10;
    });
    assert.deepEqual(await Promise.all([task(1), task(2), task(3)]), [10, 20, 30]);
    assert.equal(most, 1);
    assert.deepEqual(order, [1, 2, 3]);
  });

  it("carries on after a failure, which only the caller that asked sees", async () => {
    const task = oneAtATime(async (n: number) => {
      if (n === 1) throw new Error("broken");
      return n;
    });
    const [first, second] = await Promise.allSettled([task(1), task(2)]);
    assert.equal(first.status, "rejected");
    assert.deepEqual(second, { status: "fulfilled", value: 2 });
  });
});
