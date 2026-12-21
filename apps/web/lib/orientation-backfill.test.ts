import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids, photo, world, NEW_DISPLAY_BYTES, THUMB_BYTES } from "./backfill-fixtures.ts";
import { legacyMasterKey, orientationFixKey, photoObjectKeys } from "./r2.ts";
import { backfillThumbnails, formatBackfillReport } from "./thumbnail-backfill.ts";

const [first, second, third] = ids as [string, string, string];

// A photograph that is completely backfilled: a JPEG display file, a thumbnail and a saved size.
function finished(id: string, extra: Parameters<typeof photo>[1] = {}) {
  const keys = photoObjectKeys(id);
  return photo(id, { display_key: keys.display, thumb_key: keys.thumb, width: 4096, height: 3072, ...extra });
}

const puts = (log: string[]) => log.filter((line) => line.startsWith("put "));

describe("a dry run that fixes the orientation of one photograph", () => {
  it("reads the master, reports what it would remake, and writes nothing", async () => {
    const w = world([finished(first), finished(second)]);
    const outcome = await backfillThumbnails(w.deps, { apply: false, fixOrientation: { [first]: 6 } });
    const result = outcome.results.find((item) => item.id === first);
    assert.equal(result?.status, "would-create");
    assert.equal(result?.orientation, 6);
    assert.deepEqual(result?.copies, ["master", "display", "thumbnail"]);
    assert.deepEqual({ from: [result?.oldWidth, result?.oldHeight], to: [result?.width, result?.height] }, { from: [4096, 3072], to: [3072, 4096] });
    assert.equal(w.log.some((line) => line.startsWith("read ")), true);
    assert.deepEqual(w.log.filter((line) => /^(put|save)/.test(line)), []);
    assert.equal(w.rows.get(first)?.width, 4096);
  });

  it("leaves a finished photograph that has no fix alone, as it always did", async () => {
    const w = world([finished(first), finished(second)]);
    const outcome = await backfillThumbnails(w.deps, { apply: false, fixOrientation: { [first]: 6 } });
    assert.equal(outcome.results.find((item) => item.id === second)?.status, "skipped");
    assert.equal(outcome.summary.wouldCreate, 1);
  });
});

describe("a fix of the orientation writes the master back in the format and under the key it already has", () => {
  it("makes a JPEG master for a JPEG one and puts it back at its own key", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.deepEqual(w.formats, ["jpeg"]);
    assert.ok(puts(w.log).includes(`put ${photoObjectKeys(first).master}`));
  });

  it("keeps a lossless WebP master lossless and puts it back at its own key, never as a JPEG under a WebP name", async () => {
    const w = world([finished(first, { master_key: legacyMasterKey(first) })]);
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.deepEqual(w.formats, ["webp"]);
    assert.ok(puts(w.log).includes(`put ${legacyMasterKey(first)}`));
    assert.ok(!puts(w.log).includes(`put ${photoObjectKeys(first).master}`));
  });
});

describe("running a fix of the orientation for real", () => {
  it("stores the thumbnail and display file, saves the row, writes the marker and the master, then saves the row again so its version moves after the last file", async () => {
    const w = world([finished(first)]);
    const keys = photoObjectKeys(first);
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(outcome.summary.created, 1);
    assert.deepEqual(w.log.filter((line) => /^(put|save)/.test(line)), [
      `put ${keys.thumb}`,
      `put ${keys.display}`,
      `save ${first}`,
      `put ${orientationFixKey(first)}`,
      `put ${keys.master}`,
      `save ${first}`,
    ]);
  });

  it("saves the same values the second time, since a save of any kind moves the photograph's version", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(w.saved.length, 2);
    assert.deepEqual(w.saved[1], w.saved[0]);
  });

  it("says plainly not to run the fix again if only the last save fails, because the photograph is already turned", async () => {
    const w = world([finished(first)]);
    const save = w.deps.saveRow;
    let calls = 0;
    w.deps.saveRow = async (id, values) => {
      calls += 1;
      if (calls === 2) throw new Error("Could not save the photograph row");
      return save(id, values);
    };
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(outcome.summary.failed, 1);
    const reason = outcome.results[0]?.reason ?? "";
    assert.match(reason, /already turned/);
    assert.match(reason, /do not run the fix again/i);
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 5);
  });

  it("saves a photograph that is not being turned once, since no file is written after its row", async () => {
    const w = world([photo(first)]);
    await backfillThumbnails(w.deps, { apply: true });
    assert.equal(w.saved.length, 1);
  });

  it("saves the turned size, which is the master's new width and height", async () => {
    const w = world([finished(first)]);
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.deepEqual({ width: w.rows.get(first)?.width, height: w.rows.get(first)?.height }, { width: 3072, height: 4096 });
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 5);
  });

  it("fixes a photograph that still has its old display file and no thumbnail, before the master is written, and again after", async () => {
    const w = world([photo(first)]);
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 8 } });
    const keys = photoObjectKeys(first);
    const values = { thumb_key: keys.thumb, width: 3072, height: 4096, display_key: keys.display };
    assert.deepEqual(w.saved, [
      { id: first, values },
      { id: first, values },
    ]);
    assert.equal(w.objects.get(keys.thumb)?.byteLength, THUMB_BYTES);
    assert.equal(w.objects.get(keys.display)?.byteLength, NEW_DISPLAY_BYTES);
  });

  it("does the ordinary backfill for the others in the same run, and fixes only the one named", async () => {
    const w = world([finished(first), photo(second), finished(third)]);
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.deepEqual(outcome.results.map((item) => item.status), ["created", "created", "skipped"]);
    assert.ok(puts(w.log).includes(`put ${photoObjectKeys(first).master}`));
    assert.ok(!puts(w.log).includes(`put ${photoObjectKeys(second).master}`));
    assert.ok(!puts(w.log).includes(`put ${photoObjectKeys(third).master}`));
  });

  it("names a photograph that does not exist as failed and still handles the rest", async () => {
    const w = world([finished(first)]);
    const missing = "00000000-0000-4000-8000-0000000000ff";
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6, [missing]: 3 } });
    assert.equal(outcome.results.find((item) => item.id === missing)?.status, "failed");
    assert.match(outcome.results.find((item) => item.id === missing)?.reason ?? "", /no such photograph/);
    assert.equal(outcome.results.find((item) => item.id === first)?.status, "created");
    assert.equal(outcome.summary.failed, 1);
  });
});

describe("a fix that goes wrong part way", () => {
  it("writes nothing for a photograph whose master or display key is not built from its id", async () => {
    for (const bad of [{ master_key: "photos/elsewhere/master.webp" }, { display_key: "photos/elsewhere/display.jpg" }]) {
      const w = world([finished(first, bad)]);
      const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
      assert.equal(outcome.results[0]?.status, "failed");
      assert.deepEqual(w.log.filter((line) => /^(put|save)/.test(line)), []);
    }
  });

  it("writes nothing for a photograph whose master is missing", async () => {
    const w = world([finished(first)]);
    w.objects.delete(photoObjectKeys(first).master);
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(outcome.results[0]?.status, "failed");
    assert.deepEqual(w.log.filter((line) => /^(put|save)/.test(line)), []);
  });

  it("leaves the master and the row alone when the display file cannot be stored", async () => {
    const w = world([finished(first)], {});
    const original = w.deps.putObject;
    w.deps.putObject = async (key, bytes) => {
      if (key.endsWith("display.jpg")) throw new Error("storage");
      await original(key, bytes);
    };
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(outcome.results[0]?.status, "failed");
    assert.deepEqual(w.saved, []);
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 4);
  });

  it("does not touch the master when the row cannot be saved, so a retry starts clean", async () => {
    const w = world([finished(first)]);
    const originalSave = w.deps.saveRow;
    w.deps.saveRow = async () => {
      throw new Error("Could not save the photograph row");
    };
    const failed = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(failed.results[0]?.status, "failed");
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 4);
    w.deps.saveRow = originalSave;
    const retried = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(retried.results[0]?.status, "created");
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 5);
  });

  it("reports a master that could not be stored as failed, and finishes when it is run again", async () => {
    const w = world([finished(first)]);
    const original = w.deps.putObject;
    w.deps.putObject = async (key, bytes) => {
      if (key === photoObjectKeys(first).master) throw new Error("storage");
      await original(key, bytes);
    };
    const failed = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(failed.results[0]?.status, "failed");
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 4);
    w.deps.putObject = original;
    const retried = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [first]: 6 } });
    assert.equal(retried.results[0]?.status, "created");
    assert.equal(w.objects.get(photoObjectKeys(first).master)?.byteLength, 5);
  });
});

describe("the report of a fix", () => {
  it("says the master is rewritten, the orientation, and the size before and after", async () => {
    const w = world([finished(first)]);
    const outcome = await backfillThumbnails(w.deps, { apply: false, fixOrientation: { [first]: 6 } });
    const lines = formatBackfillReport(outcome, { apply: false });
    const line = lines.find((item) => item.includes(first)) ?? "";
    assert.match(line, /master/);
    assert.match(line, /orientation 6/);
    assert.match(line, /4096x3072 -> 3072x4096/);
    assert.match(lines.at(-1) ?? "", /Nothing was written/);
  });
});
