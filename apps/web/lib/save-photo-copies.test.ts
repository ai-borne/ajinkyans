import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CloudflareEnv } from "./env.ts";
import { discardPhotoCopies, savePhotoCopies } from "./save-photo-copies.ts";
import { photoObjectKeys } from "./r2.ts";
import { createTimingLog, runWithTimingLog } from "./server-timing.ts";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const keys = photoObjectKeys(id);
const copies = { thumb: new Uint8Array([1]), display: new Uint8Array([2]), master: new Uint8Array([3]) };

// A bucket whose writes end only when the test says so, and which remembers what it holds.
function bucket(failing: string[] = [], deleteFails = false) {
  const log: string[] = [];
  const held = new Map<string, unknown>();
  const state = { open: 0, most: 0 };
  const worker = {
    PHOTOS_BUCKET: {
      put: async (key: string, body: unknown) => {
        state.open += 1;
        state.most = Math.max(state.most, state.open);
        // The master is the biggest file, so it lands last.
        await new Promise((resolve) => setTimeout(resolve, key === keys.master ? 15 : 2));
        state.open -= 1;
        log.push(`put ${key}`);
        if (failing.includes(key)) throw new Error("down");
        held.set(key, body);
      },
      delete: async (gone: string[]) => {
        log.push(`delete ${gone.length}`);
        if (deleteFails) throw new Error("down");
        for (const key of gone) held.delete(key);
      },
    },
  } as unknown as CloudflareEnv;
  return { worker, log, held, state };
}

describe("saving a photograph's three files", () => {
  it("writes all three at the same time, each under its own key", async () => {
    const { worker, held, state } = bucket();
    await savePhotoCopies(worker, id, copies);
    assert.equal(state.most, 3);
    assert.deepEqual(Object.fromEntries(held), { [keys.thumb]: copies.thumb, [keys.display]: copies.display, [keys.master]: copies.master });
  });

  for (const copy of ["thumb", "display", "master"] as const) {
    it(`fails when the ${copy} fails, and removes the others only after every write has ended, so nothing is left behind`, async () => {
      const { worker, log, held, state } = bucket([keys[copy]]);
      await assert.rejects(() => savePhotoCopies(worker, id, copies), /storage/);
      assert.equal(log.at(-1), "delete 3");
      assert.equal(log.filter((line) => line.startsWith("delete")).length, 1);
      assert.equal(state.open, 0);
      assert.equal(held.size, 0);
    });
  }

  it("still says storage failed when the clean-up fails too", async () => {
    const { worker } = bucket([keys.thumb], true);
    await assert.rejects(() => savePhotoCopies(worker, id, copies), /storage/);
  });

  it("discards exactly this photograph's three files, and never throws", async () => {
    const { worker, held } = bucket();
    await savePhotoCopies(worker, id, copies);
    held.set("photos/another/thumb.jpg", copies.thumb);
    await discardPhotoCopies(worker, id);
    assert.deepEqual([...held.keys()], ["photos/another/thumb.jpg"]);
    await discardPhotoCopies(bucket([], true).worker, id);
  });

  it("times the wait for all three as one entry, because the three writes' own times overlap and add up to more", async () => {
    const log = createTimingLog();
    await runWithTimingLog(log, () => savePhotoCopies(bucket().worker, id, copies));
    const wait = Number(/r2-save;dur=([\d.]+)/.exec(log.header())?.[1]);
    const added = Number(/r2-write;dur=([\d.]+);desc="binding x3"/.exec(log.header())?.[1]);
    assert.ok(wait > 0 && wait < added, log.header());
    assert.ok(!log.header().includes(id));
  });
});
