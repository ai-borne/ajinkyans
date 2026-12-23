import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cachedFor, type Kept, type SharedMemory } from "./timed-cache.ts";

// The memory in front of the landing page's public facts: one question per window, however many visitors arrive.
describe("cachedFor", () => {
  it("asks once, then gives the same answer back until the window has passed", async () => {
    let clock = 5_000;
    let asked = 0;
    const read = cachedFor(60, async () => (asked += 1), { now: () => clock });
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
    }, { now: () => 0 });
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
    }, { now: () => 0 });
    await assert.rejects(read(), /down/);
    assert.equal(await read(), "back");
    assert.equal(asked, 2);
  });
});

// A second memory behind the first, shared by every worker in a data centre.
function sharedMemory(start: Kept<string> | null = null) {
  const memory = { kept: start, reads: 0 };
  const shared: SharedMemory<string> = {
    read: async () => {
      memory.reads += 1;
      return memory.kept;
    },
    write: async (kept) => void (memory.kept = kept),
  };
  return { memory, shared };
}

describe("cachedFor with a shared memory behind it", () => {
  const settled = () => new Promise((resolve) => setImmediate(resolve));

  it("writes a fresh answer there with the time it was asked, and another worker uses it without asking", async () => {
    const { memory, shared } = sharedMemory();
    assert.equal(await cachedFor(60, async () => "counts", { now: () => 5_000, shared })(), "counts");
    await settled();
    assert.deepEqual(memory.kept, { at: 5_000, value: "counts" });
    const other = cachedFor(60, async () => assert.fail("asked again"), { now: () => 5_059, shared });
    assert.equal(await other(), "counts");
  });

  it("never lets an answer grow older than the window by passing from one memory to the other", async () => {
    let clock = 5_050;
    let asked = 0;
    const { shared } = sharedMemory({ at: 5_000, value: "old" });
    const read = cachedFor(60, async () => `new ${(asked += 1)}`, { now: () => clock, shared });
    assert.equal(await read(), "old");
    clock = 5_060;
    assert.equal(await read(), "new 1");
  });

  it("asks when what is there is too old, or from a clock that is ahead", async () => {
    for (const at of [4_940, 5_001]) {
      const { shared } = sharedMemory({ at, value: "wrong" });
      assert.equal(await cachedFor(60, async () => "new", { now: () => 5_000, shared })(), "new");
    }
  });

  it("still answers when the shared memory cannot be read or written", async () => {
    const shared: SharedMemory<string> = { read: () => Promise.reject(new Error("down")), write: () => Promise.reject(new Error("full")) };
    assert.equal(await cachedFor(60, async () => "counts", { shared })(), "counts");
    await settled();
  });

  it("never writes a failure there", async () => {
    const { memory, shared } = sharedMemory();
    await assert.rejects(cachedFor(60, () => Promise.reject(new Error("down")), { shared })(), /down/);
    await settled();
    assert.equal(memory.kept, null);
  });

  it("hands the question over to be finished even if the visitor who asked it leaves", async () => {
    const handed: Promise<unknown>[] = [];
    const { shared } = sharedMemory();
    await cachedFor(60, async () => "counts", { shared, background: (work) => void handed.push(work) })();
    assert.ok(handed.length > 0);
    await Promise.all(handed);
    const failing = cachedFor(60, () => Promise.reject(new Error("down")), { background: (work) => void handed.push(work) });
    await assert.rejects(failing(), /down/);
    // Handed over with its failure already dealt with, so it cannot surface as an unhandled one.
    await Promise.all(handed);
  });
});
