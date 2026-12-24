import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { THUMB_TARGET_BYTES } from "@ajinkyans/core";
import { THUMB_BYTES, ids, photo, world } from "./backfill-fixtures.ts";
import { photoObjectKeys } from "./r2.ts";
import { backfillThumbnails, formatBackfillReport } from "./thumbnail-backfill.ts";

// A photograph that has every file, with a thumbnail of the given weight already stored.
const [id] = ids as [string];
const keys = photoObjectKeys(id);
const complete = photo(id, { display_key: keys.display, thumb_key: keys.thumb, width: 4096, height: 3072 });
function withThumbnailOf(bytes: number) {
  const w = world([complete]);
  w.sizes.set(keys.thumb, bytes);
  return w;
}

describe("thumbnails stored heavier than a grid of them should be", () => {
  it("are made again from the master, and the row is saved after, so their address changes", async () => {
    const w = withThumbnailOf(76 * 1024);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.summary.created, 1);
    assert.deepEqual(w.log, [`read ${keys.master}`, `put ${keys.thumb}`, `save ${id}`]);
    assert.deepEqual(w.saved, [{ id, values: { thumb_key: keys.thumb, width: 4096, height: 3072 } }]);
    assert.equal(w.objects.get(keys.thumb)?.byteLength, THUMB_BYTES);
  });

  it("are only reported by a dry run, with the weight before and after", async () => {
    const w = withThumbnailOf(76 * 1024);
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    assert.deepEqual(w.log, [`read ${keys.master}`]);
    assert.match(formatBackfillReport(outcome, { apply: false }).join("\n"), /thumbnail 76 KB -> 29 KB/);
  });

  it("are left alone when they are light enough already, and the master is not even read", async () => {
    const w = withThumbnailOf(THUMB_TARGET_BYTES);
    assert.equal((await backfillThumbnails(w.deps, { apply: true })).summary.skipped, 1);
    assert.deepEqual(w.log, []);
  });

  it("are left alone when the new one would be no lighter, so a second run changes nothing", async () => {
    const w = withThumbnailOf(76 * 1024);
    w.deps.encodeCopies = () => ({ display: new Uint8Array(1), thumb: new Uint8Array(76 * 1024), width: 4096, height: 3072 });
    assert.equal((await backfillThumbnails(w.deps, { apply: true })).summary.skipped, 1);
    assert.deepEqual(w.log, [`read ${keys.master}`]);
  });

  it("fail alone when their weight cannot be read, and the photographs after them are still done", async () => {
    const other = photo(ids[1]!, { display_key: photoObjectKeys(ids[1]!).display });
    const w = world([complete, other]);
    const sizeOf = w.deps.objectSize;
    w.deps.objectSize = async (key) => (key === keys.thumb ? Promise.reject(new Error("storage")) : sizeOf(key));
    const { summary, results } = await backfillThumbnails(w.deps, { apply: true });
    assert.deepEqual([summary.failed, summary.created], [1, 1]);
    assert.equal(results[0]?.reason, "Error: storage");
  });
});
