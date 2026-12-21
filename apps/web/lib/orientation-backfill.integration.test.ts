import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids, photo, world } from "./backfill-fixtures.ts";
import { encodeDerivedCopies, reorientPhoto } from "./image-encode.ts";
import { quarterFile, readQuarters, upright } from "./image-fixtures.ts";
import { orientationFixKey, photoObjectKeys } from "./r2.ts";
import { backfillThumbnails } from "./thumbnail-backfill.ts";

const [sidewaysId, uprightId, legacyId] = ids as [string, string, string];
const WIDE = { width: 64, height: 32 };

// The real encoder behind the real backfill, over a stand-in database and bucket.
function setup() {
  const sideways = quarterFile(WIDE.width, WIDE.height, "jpeg");
  const finished = (id: string) => {
    const keys = photoObjectKeys(id);
    return photo(id, { display_key: keys.display, thumb_key: keys.thumb, ...WIDE });
  };
  const w = world([finished(sidewaysId), finished(uprightId), photo(legacyId)], {
    encodeCopies: encodeDerivedCopies,
    reorient: reorientPhoto,
  });
  for (const id of ids) w.objects.set(photoObjectKeys(id).master, id === uprightId ? quarterFile(64, 32, "jpeg") : sideways);
  return { w, sideways };
}

const stored = (w: ReturnType<typeof setup>["w"], id: string, name: "master" | "display" | "thumb") =>
  w.objects.get(photoObjectKeys(id)[name])!;

describe("fixing a photograph that was stored sideways, end to end", () => {
  it("shows what it would do in a dry run, and changes nothing", async () => {
    const { w } = setup();
    const before = new Map(w.objects);
    const outcome = await backfillThumbnails(w.deps, { apply: false, fixOrientation: { [sidewaysId]: 6 } });
    const result = outcome.results.find((item) => item.id === sidewaysId);
    assert.equal(result?.status, "would-create");
    assert.deepEqual([result?.oldWidth, result?.oldHeight, result?.width, result?.height], [64, 32, 32, 64]);
    assert.deepEqual(w.objects, before);
    assert.deepEqual(w.rows.get(sidewaysId) && { width: w.rows.get(sidewaysId)?.width, height: w.rows.get(sidewaysId)?.height }, WIDE);
  });

  it("stores the master, the display file and the thumbnail the right way up, and saves the turned size", async () => {
    const { w } = setup();
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 6 } });
    assert.equal(outcome.results.find((item) => item.id === sidewaysId)?.status, "created");
    for (const name of ["master", "display", "thumb"] as const) {
      const read = readQuarters(stored(w, sidewaysId, name));
      assert.deepEqual(read.quarters, upright[6].quarters, name);
      assert.deepEqual({ width: read.width, height: read.height }, { width: 32, height: 64 }, name);
    }
    assert.deepEqual(
      { width: w.rows.get(sidewaysId)?.width, height: w.rows.get(sidewaysId)?.height },
      { width: 32, height: 64 },
    );
    assert.equal(w.rows.get(sidewaysId)?.display_key, photoObjectKeys(sidewaysId).display);
  });

  it("leaves every other photograph's files alone, and still backfills the one that needed it", async () => {
    const { w } = setup();
    const untouched = { master: stored(w, uprightId, "master"), display: stored(w, uprightId, "display") };
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 6 } });
    assert.equal(stored(w, uprightId, "master"), untouched.master);
    assert.equal(w.objects.get(photoObjectKeys(uprightId).display), untouched.display);
    // The legacy photograph got the ordinary backfill, and its master was not rewritten.
    assert.equal(w.rows.get(legacyId)?.display_key, photoObjectKeys(legacyId).display);
    assert.deepEqual(readQuarters(stored(w, legacyId, "master")).quarters, upright[1].quarters);
  });

  it("leaves nothing for an ordinary backfill to do afterwards", async () => {
    const { w } = setup();
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 6 } });
    const again = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(again.summary.created, 0);
    assert.equal(again.summary.failed, 0);
  });

  it("is not turned back by the opposite orientation while its marker stands: a second run changes no file", async () => {
    const { w } = setup();
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 6 } });
    const turned = new Map(w.objects);
    const outcome = await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 8 } });
    assert.equal(outcome.results.find((item) => item.id === sidewaysId)?.status, "skipped");
    assert.deepEqual(w.objects, turned);
  });

  it("is undone exactly by the opposite orientation, once its marker has been removed on purpose", async () => {
    const { w, sideways } = setup();
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 6 } });
    w.objects.delete(orientationFixKey(sidewaysId));
    await backfillThumbnails(w.deps, { apply: true, fixOrientation: { [sidewaysId]: 8 } });
    assert.deepEqual(readQuarters(stored(w, sidewaysId, "master")), readQuarters(sideways));
    assert.deepEqual(
      { width: w.rows.get(sidewaysId)?.width, height: w.rows.get(sidewaysId)?.height },
      { width: 64, height: 32 },
    );
  });
});

describe("a phone photograph at its real size", () => {
  it("is turned to 3024x4032, with a 1200x1600 display file and a 360x480 thumbnail", () => {
    const made = reorientPhoto(quarterFile(4032, 3024, "jpeg"), 6, "jpeg");
    const sizes = [made.master, made.display, made.thumb].map((copy) => {
      const { width, height, quarters } = readQuarters(copy);
      assert.deepEqual(quarters, upright[6].quarters);
      return `${width}x${height}`;
    });
    assert.deepEqual(sizes, ["3024x4032", "1200x1600", "360x480"]);
    assert.deepEqual({ width: made.width, height: made.height }, { width: 3024, height: 4032 });
  });
});
