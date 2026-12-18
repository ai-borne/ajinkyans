import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids, photo, world, NEW_DISPLAY_BYTES, OLD_DISPLAY_BYTES, THUMB_BYTES } from "./backfill-fixtures.ts";
import { legacyDisplayKey, photoObjectKeys } from "./r2.ts";
import { backfillThumbnails, formatBackfillReport } from "./thumbnail-backfill.ts";

const puts = (log: string[]) => log.filter((line) => line.startsWith("put "));

describe("regenerating the display file of a photograph that has the lossless one", () => {
  it("stores the lossy file at the display.jpg key built from the id, then points the row at it, after the thumbnail", async () => {
    const w = world([photo(ids[0]!)]);
    const keys = photoObjectKeys(ids[0]!);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.summary.created, 1);
    assert.deepEqual(puts(w.log), [`put ${keys.thumb}`, `put ${keys.display}`]);
    assert.ok(w.log.indexOf(`put ${keys.display}`) < w.log.indexOf(`save ${ids[0]}`));
    assert.deepEqual(w.saved, [
      { id: ids[0], values: { thumb_key: keys.thumb, width: 4096, height: 3072, display_key: keys.display } },
    ]);
    assert.equal(w.objects.get(keys.display)?.byteLength, NEW_DISPLAY_BYTES);
  });

  it("changes the row in one save, so a photograph never has a thumbnail without its size or a display key without its file", async () => {
    const w = world([photo(ids[0]!)]);
    await backfillThumbnails(w.deps, { apply: true });
    assert.equal(w.saved.length, 1);
  });

  it("never writes the master, and keeps the old lossless file where it is, so the change can be undone", async () => {
    const w = world([photo(ids[0]!)]);
    const before = w.objects.get(photoObjectKeys(ids[0]!).master);
    w.objects.set(legacyDisplayKey(ids[0]!), new Uint8Array([7]));
    await backfillThumbnails(w.deps, { apply: true });
    assert.deepEqual(puts(w.log).filter((line) => /master|display\.webp/.test(line)), []);
    assert.equal(w.objects.get(photoObjectKeys(ids[0]!).master), before);
    assert.deepEqual(w.objects.get(legacyDisplayKey(ids[0]!)), new Uint8Array([7]));
    assert.equal(w.rows.get(ids[0]!)?.master_key, photoObjectKeys(ids[0]!).master);
  });

  it("does nothing the second time, whichever way the first run ended up", async () => {
    const w = world(ids.map((id) => photo(id)));
    await backfillThumbnails(w.deps, { apply: true });
    const afterFirst = w.log.length;
    const second = await backfillThumbnails(w.deps, { apply: true });
    assert.deepEqual(second.summary, { created: 0, wouldCreate: 0, skipped: 3, failed: 0 });
    assert.equal(w.log.length, afterFirst);
  });

  it("writes only the display file for a photograph that already has its thumbnail and size", async () => {
    const keys = photoObjectKeys(ids[0]!);
    const w = world([photo(ids[0]!, { thumb_key: keys.thumb, width: 3000, height: 2000 })]);
    await backfillThumbnails(w.deps, { apply: true });
    assert.deepEqual(puts(w.log), [`put ${keys.display}`]);
    assert.deepEqual(w.saved, [{ id: ids[0], values: { display_key: keys.display } }]);
    assert.equal(w.rows.get(ids[0]!)?.width, 3000);
  });

  it("leaves a photograph whose display file is already a JPEG alone", async () => {
    const keys = photoObjectKeys(ids[0]!);
    const done = photo(ids[0]!, { display_key: keys.display, thumb_key: keys.thumb, width: 3000, height: 2000 });
    const w = world([done]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results[0]?.status, "skipped");
    assert.deepEqual(w.log, []);
  });

  it("does not point the row at a display file that was not stored", async () => {
    const w = world([photo(ids[0]!)], {
      putObject: async (key) => {
        if (key.endsWith("display.jpg")) throw new Error("storage");
      },
    });
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results[0]?.status, "failed");
    assert.deepEqual(w.saved, []);
    assert.equal(w.rows.get(ids[0]!)?.display_key, legacyDisplayKey(ids[0]!));
    assert.equal(w.rows.get(ids[0]!)?.thumb_key, null);
  });

  it("finishes the job on a second run after a failed save, rewriting the same files", async () => {
    let failing = true;
    const w = world([photo(ids[0]!)]);
    const save = w.deps.saveRow;
    w.deps.saveRow = async (id, values) => {
      if (failing) throw new Error("database");
      return save(id, values);
    };
    assert.equal((await backfillThumbnails(w.deps, { apply: true })).summary.failed, 1);
    assert.equal(w.rows.get(ids[0]!)?.display_key, legacyDisplayKey(ids[0]!));
    failing = false;
    assert.equal((await backfillThumbnails(w.deps, { apply: true })).summary.created, 1);
    assert.equal(w.rows.get(ids[0]!)?.display_key, photoObjectKeys(ids[0]!).display);
  });

  it("refuses a display key that is not built from the photograph's id, and writes nothing for it", async () => {
    const odd = photo(ids[0]!, { display_key: "photos/other/display.webp" });
    const w = world([odd]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results[0]?.status, "failed");
    assert.match(outcome.results[0]?.reason ?? "", /display key/);
    assert.deepEqual(w.log, []);
  });

  it("uses the same copies for the thumbnail and the display file, from one reading of the master", async () => {
    const w = world([photo(ids[0]!)]);
    await backfillThumbnails(w.deps, { apply: true });
    assert.deepEqual(w.log.filter((line) => line.startsWith("read ")), [`read ${photoObjectKeys(ids[0]!).master}`]);
  });
});

describe("the dry run of the display regeneration", () => {
  it("writes nothing and changes no row, and reports old and new sizes", async () => {
    const w = world(ids.map((id) => photo(id)));
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    assert.equal(outcome.summary.wouldCreate, 3);
    assert.deepEqual(puts(w.log), []);
    assert.deepEqual(w.saved, []);
    for (const row of w.rows.values()) assert.equal(row.display_key, legacyDisplayKey(row.id));
    const first = outcome.results[0];
    assert.equal(first?.oldDisplayBytes, OLD_DISPLAY_BYTES);
    assert.equal(first?.newDisplayBytes, NEW_DISPLAY_BYTES);
    assert.equal(first?.thumbBytes, THUMB_BYTES);
  });

  it("prints each photograph's old and new display size and says which files would be written", async () => {
    const w = world([photo(ids[0]!)]);
    const text = formatBackfillReport(await backfillThumbnails(w.deps, { apply: false }), { apply: false }).join("\n");
    assert.match(text, /display 2441 KB -> 195 KB/);
    assert.match(text, /thumbnail 29 KB/);
    assert.match(text, /thumbnail, display/);
    assert.match(text, /nothing was written/i);
  });

  it("totals the old and new display bytes across the photographs", async () => {
    const w = world(ids.map((id) => photo(id)));
    const text = formatBackfillReport(await backfillThumbnails(w.deps, { apply: false }), { apply: false }).join("\n");
    assert.match(text, /Display files: 7324 KB -> 586 KB across 3/);
  });

  it("copes with an old display file whose size is unknown", async () => {
    const w = world([photo(ids[0]!)]);
    w.deps.objectSize = async () => null;
    const text = formatBackfillReport(await backfillThumbnails(w.deps, { apply: false }), { apply: false }).join("\n");
    assert.match(text, /display unknown -> 195 KB/);
  });
});
