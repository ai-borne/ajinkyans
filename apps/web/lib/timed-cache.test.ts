import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cachedFor } from "./timed-cache.ts";

// The short in-worker memory in front of public_counts(): one question per window, however many visitors arrive.
describe("cachedFor", () => {
  it("asks once, then gives the same answer back until the window has passed", async () => {
    let clock = 5_000;
    let asked = 0;
    const read = cachedFor(60, async () => (asked += 1), () => clock);
    assert.equal(await read(), 1);
    clock += 59;
    assert.equal(await read(), 1);
    clock += 1;
    assert.equal(await read(), 2);
    assert.equal(asked, 2);
  });

  it("shares one question between callers who ask at the same moment", async () => {
    let asked = 0;
    let answer: (value: string) => void = () => undefined;
    const read = cachedFor(60, () => {
      asked += 1;
      return new Promise<string>((resolve) => {
        answer = resolve;
      });
    }, () => 0);
    const both = Promise.all([read(), read()]);
    answer("counts");
    assert.deepEqual(await both, ["counts", "counts"]);
    assert.equal(asked, 1);
  });

  it("passes a failure on and does not keep it, so the next caller asks again", async () => {
    let asked = 0;
    const read = cachedFor(60, async () => {
      asked += 1;
      if (asked === 1) throw new Error("down");
      return "back";
    }, () => 0);
    await assert.rejects(read(), /down/);
    assert.equal(await read(), "back");
    assert.equal(asked, 2);
  });
});
