import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids, photo, TURNED_MASTER_BYTES, world } from "./backfill-fixtures.ts";
import { parseMarker } from "./orientation-fix-marker.ts";
import { orientationFixKey, photoObjectKeys } from "./r2.ts";
import { backfillThumbnails, formatBackfillReport } from "./thumbnail-backfill.ts";

const [first, second] = ids as [string, string];

function finished(id: string) {
  const keys = photoObjectKeys(id);
  return photo(id, { display_key: keys.display, thumb_key: keys.thumb, width: 4096, height: 3072 });
}

const fix = (id: string, orientation: 6 | 8 = 6) => ({ apply: true, fixOrientation: { [id]: orientation } });
const writes = (log: string[]) => log.filter((line) => /^(put|save)/.test(line));

describe("fixing the same photograph twice", () => {
  it("turns it once, and the second run changes nothing", async () => {
    const w = world([finished(first)]);
    const keys = photoObjectKeys(first);
    const once = await backfillThumbnails(w.deps, fix(first));
    assert.equal(once.results[0]?.status, "created");
    const afterFirst = new Map(w.objects);
    w.log.length = 0;
    const twice = await backfillThumbnails(w.deps, fix(first));
    assert.equal(twice.results[0]?.status, "skipped");
    assert.match(twice.results[0]?.reason ?? "", /already turned/);
    assert.deepEqual(writes(w.log), []);
    assert.deepEqual(w.objects, afterFirst);
    assert.equal(w.objects.get(keys.master)?.byteLength, TURNED_MASTER_BYTES);
    assert.equal(w.saved.length, 2, "the second run saved no row");
  });

  it("does not turn it a second time even if a different orientation is asked for", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, fix(first, 6));
    w.log.length = 0;
    const undo = await backfillThumbnails(w.deps, fix(first, 8));
    assert.equal(undo.results[0]?.status, "skipped");
    assert.deepEqual(writes(w.log), []);
  });

  it("says so in a dry run too, and writes nothing", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, fix(first));
    w.log.length = 0;
    const dry = await backfillThumbnails(w.deps, { apply: false, fixOrientation: { [first]: 6 } });
    assert.equal(dry.results[0]?.status, "skipped");
    assert.deepEqual(writes(w.log), []);
    assert.match(formatBackfillReport(dry, { apply: false }).join("\n"), /already turned/);
  });

  it("counts the second run as skipped, not failed, so the command still succeeds", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, fix(first));
    const again = await backfillThumbnails(w.deps, fix(first));
    assert.deepEqual(again.summary, { created: 0, wouldCreate: 0, skipped: 1, failed: 0 });
  });

  it("guards each photograph on its own: another one named later is still fixed", async () => {
    const w = world([finished(first), finished(second)]);
    await backfillThumbnails(w.deps, fix(first));
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6, [second]: 6 } });
    assert.deepEqual(outcome.results.map((item) => item.status), ["skipped", "created"]);
  });
});

describe("the marker is written at the safe moment", () => {
  it("goes in after the row is saved and before the master is overwritten", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, fix(first));
    const keys = photoObjectKeys(first);
    assert.deepEqual(writes(w.log), [
      `put ${keys.thumb}`,
      `put ${keys.display}`,
      `save ${first}`,
      `put ${orientationFixKey(first)}`,
      `put ${keys.master}`,
      `save ${first}`,
    ]);
  });

  it("records the hash of the master before and after the turn, and the orientation", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, fix(first, 8));
    const recorded = parseMarker(w.objects.get(orientationFixKey(first))!);
    assert.equal(recorded?.orientation, 8);
    assert.notEqual(recorded?.before, recorded?.after);
  });

  it("is not written for a photograph that is not being turned", async () => {
    const w = world([finished(first), photo(second)]);
    await backfillThumbnails(w.deps, { apply: true });
    assert.equal(w.objects.has(orientationFixKey(first)), false);
    assert.equal(w.objects.has(orientationFixKey(second)), false);
  });

  it("is not written in a dry run", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, { apply: false, fixOrientation: { [first]: 6 } });
    assert.equal(w.objects.has(orientationFixKey(first)), false);
  });
});

describe("a fix that stops part way can be finished, never repeated", () => {
  it("leaves the master alone and writes nothing more when the marker cannot be stored", async () => {
    const w = world([finished(first)]);
    const put = w.deps.putObject;
    w.deps.putObject = async (key, bytes) => {
      if (key.endsWith("orientation-fix.json")) throw new Error("storage");
      await put(key, bytes);
    };
    const outcome = await backfillThumbnails(w.deps, fix(first));
    assert.equal(outcome.results[0]?.status, "failed");
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 4);
  });

  it("finishes the turn when run again after the master could not be stored, and then refuses a third run", async () => {
    const w = world([finished(first)]);
    const put = w.deps.putObject;
    w.deps.putObject = async (key, bytes) => {
      if (key === photoObjectKeys(first).master) throw new Error("storage");
      await put(key, bytes);
    };
    assert.equal((await backfillThumbnails(w.deps, fix(first))).results[0]?.status, "failed");
    w.deps.putObject = put;
    assert.equal((await backfillThumbnails(w.deps, fix(first))).results[0]?.status, "created");
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, TURNED_MASTER_BYTES);
    assert.equal((await backfillThumbnails(w.deps, fix(first))).results[0]?.status, "skipped");
  });

  it("lets a fix that turned nothing yet be corrected to another orientation", async () => {
    const w = world([finished(first)]);
    const put = w.deps.putObject;
    w.deps.putObject = async (key, bytes) => {
      if (key === photoObjectKeys(first).master) throw new Error("storage");
      await put(key, bytes);
    };
    await backfillThumbnails(w.deps, fix(first, 6));
    w.deps.putObject = put;
    assert.equal((await backfillThumbnails(w.deps, fix(first, 8))).results[0]?.status, "created");
    assert.equal(parseMarker(w.objects.get(orientationFixKey(first))!)?.orientation, 8);
  });

  it("refuses when only the last row save failed, because the master is already turned", async () => {
    const w = world([finished(first)]);
    const save = w.deps.saveRow;
    let calls = 0;
    w.deps.saveRow = async (id, values) => {
      calls += 1;
      if (calls === 2) throw new Error("Could not save the photograph row");
      return save(id, values);
    };
    assert.equal((await backfillThumbnails(w.deps, fix(first))).results[0]?.status, "failed");
    w.log.length = 0;
    const again = await backfillThumbnails(w.deps, fix(first));
    assert.equal(again.results[0]?.status, "skipped");
    assert.deepEqual(writes(w.log), []);
  });

  it("refuses, and writes nothing, when the master is neither the one the marker saw nor the turned one", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, fix(first));
    w.objects.set(photoObjectKeys(first).master, new Uint8Array([42, 42]));
    w.log.length = 0;
    const outcome = await backfillThumbnails(w.deps, fix(first));
    assert.equal(outcome.results[0]?.status, "failed");
    assert.deepEqual(writes(w.log), []);
  });

  it("refuses, and writes nothing, when the marker is damaged", async () => {
    const w = world([finished(first)]);
    w.objects.set(orientationFixKey(first), new TextEncoder().encode("{"));
    const outcome = await backfillThumbnails(w.deps, fix(first));
    assert.equal(outcome.results[0]?.status, "failed");
    assert.deepEqual(writes(w.log), []);
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 4);
  });
});
