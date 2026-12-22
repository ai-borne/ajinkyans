import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { storePhotoCopies, type PhotoStore } from "./photo-store.ts";
import { photoObjectKeys } from "./r2.ts";
import { createTimingLog, runWithTimingLog, timed } from "./server-timing.ts";

const id = "00000000-0000-4000-8000-000000000001";
const keys = photoObjectKeys(id);
const copies = { master: Uint8Array.of(3), display: Uint8Array.of(2), thumb: Uint8Array.of(1) };

function store(fails: string[] = []) {
  const held = new Map<string, Uint8Array>();
  let running = 0;
  let most = 0;
  const it: PhotoStore = {
    put: async (key, bytes) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, key === keys.master ? 5 : 1));
      running -= 1;
      if (fails.includes(key)) throw new Error("storage");
      held.set(key, bytes);
    },
    remove: async (gone) => {
      for (const key of gone) held.delete(key);
    },
  };
  return { it, held, most: () => most };
}

describe("storing a photograph's three copies", () => {
  it("writes each under its own key, all at the same time", async () => {
    const { it: bucket, held, most } = store();
    assert.equal(await storePhotoCopies(bucket, keys, copies), true);
    assert.deepEqual(Object.fromEntries(held), { [keys.master]: copies.master, [keys.display]: copies.display, [keys.thumb]: copies.thumb });
    assert.equal(most(), 3);
  });

  it("leaves nothing behind when one write fails, even a write that finishes after the failure", async () => {
    for (const key of Object.values(keys)) {
      const { it: bucket, held } = store([key]);
      assert.equal(await storePhotoCopies(bucket, keys, copies), false);
      assert.equal(held.size, 0, key);
    }
  });

  it("still answers when the clean-up fails too", async () => {
    const { it: bucket } = store([keys.thumb]);
    const broken = { ...bucket, remove: async () => Promise.reject(new Error("storage")) };
    assert.equal(await storePhotoCopies(broken, keys, copies), false);
  });

  it("times the wait for all three as one entry, because the writes' own times overlap and add up to more", async () => {
    const slowly = () => timed("one-write", "", () => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    const measured: PhotoStore = { put: slowly, remove: async () => undefined };
    const log = createTimingLog();
    await runWithTimingLog(log, () => storePhotoCopies(measured, keys, copies));
    const wait = Number(/r2-save;dur=([\d.]+)/.exec(log.header())?.[1]);
    const added = Number(/one-write;dur=([\d.]+);desc="3 calls"/.exec(log.header())?.[1]);
    assert.ok(wait > 0 && wait < added, log.header());
    assert.ok(!log.header().includes(id));
  });
});
