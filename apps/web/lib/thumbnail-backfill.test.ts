import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids, photo, world, NEW_DISPLAY_BYTES, OLD_DISPLAY_BYTES, THUMB_BYTES } from "./backfill-fixtures.ts";
import { legacyMasterKey, photoObjectKeys } from "./r2.ts";
import { backfillThumbnails, formatBackfillReport, safeReason } from "./thumbnail-backfill.ts";

// A photograph whose display file was already made as a JPEG, so only its thumbnail is missing.
const withJpegDisplay = (id: string, extra: Parameters<typeof photo>[1] = {}) =>
  photo(id, { display_key: photoObjectKeys(id).display, ...extra });

describe("a dry run of the thumbnail backfill", () => {
  it("looks at every photograph that needs a thumbnail, and writes nothing", async () => {
    const w = world(ids.map((id) => photo(id)));
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    assert.equal(outcome.summary.wouldCreate, 3);
    assert.equal(outcome.summary.created, 0);
    assert.equal(outcome.summary.failed, 0);
    assert.deepEqual(w.log.filter((line) => /^(put|save)/.test(line)), []);
    for (const row of w.rows.values()) assert.equal(row.thumb_key, null);
  });

  it("still reads each master, so a missing one is found before anything is written", async () => {
    const w = world(ids.map((id) => photo(id)));
    w.objects.delete(photoObjectKeys(ids[1]!).master);
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    assert.equal(outcome.summary.wouldCreate, 2);
    assert.equal(outcome.summary.failed, 1);
    assert.equal(outcome.results.find((result) => result.id === ids[1])?.status, "failed");
  });

  it("reports the sizes of the files, old and new", async () => {
    const w = world([photo(ids[0]!)]);
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    const result = outcome.results[0];
    assert.equal(result?.status, "would-create");
    assert.equal(result?.thumbBytes, THUMB_BYTES);
    assert.equal(result?.oldDisplayBytes, OLD_DISPLAY_BYTES);
    assert.equal(result?.newDisplayBytes, NEW_DISPLAY_BYTES);
    assert.deepEqual({ width: result?.width, height: result?.height }, { width: 4096, height: 3072 });
  });
});

describe("running the thumbnail backfill for real", () => {
  it("writes each thumbnail to the key built from its id, then saves the key and the size, in that order", async () => {
    const w = world(ids.map((id) => photo(id)));
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.summary.created, 3);
    for (const id of ids) {
      const keys = photoObjectKeys(id);
      assert.ok(w.log.indexOf(`put ${keys.thumb}`) >= 0);
      assert.ok(w.log.indexOf(`put ${keys.thumb}`) < w.log.indexOf(`save ${id}`), id);
      assert.deepEqual(
        { thumb_key: w.rows.get(id)?.thumb_key, width: w.rows.get(id)?.width, height: w.rows.get(id)?.height },
        { thumb_key: keys.thumb, width: 4096, height: 3072 },
      );
    }
  });

  it("writes only the thumbnail when the display file is already a JPEG, and leaves the master alone", async () => {
    const w = world([withJpegDisplay(ids[0]!)]);
    await backfillThumbnails(w.deps, { apply: true });
    const puts = w.log.filter((line) => line.startsWith("put "));
    assert.deepEqual(puts, [`put ${photoObjectKeys(ids[0]!).thumb}`]);
    assert.equal(w.rows.get(ids[0]!)?.display_key, photoObjectKeys(ids[0]!).display);
    assert.equal(w.rows.get(ids[0]!)?.master_key, photoObjectKeys(ids[0]!).master);
  });

  it("does nothing the second time, so running it twice is safe", async () => {
    const w = world(ids.map((id) => photo(id)));
    await backfillThumbnails(w.deps, { apply: true });
    const afterFirst = w.log.length;
    const second = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(second.summary.created, 0);
    assert.equal(second.summary.skipped, 3);
    assert.equal(w.log.length, afterFirst);
  });

  it("skips photographs that already have a thumbnail and a size, such as ones uploaded after the migration", async () => {
    const done = withJpegDisplay(ids[0]!, { thumb_key: photoObjectKeys(ids[0]!).thumb, width: 3000, height: 2000 });
    const w = world([done, photo(ids[1]!)]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results.find((result) => result.id === ids[0])?.status, "skipped");
    assert.equal(outcome.summary.created, 1);
    assert.deepEqual(w.log.filter((line) => line.includes(ids[0]!)), []);
  });

  it("finishes a photograph that has a thumbnail key but no size", async () => {
    const half = withJpegDisplay(ids[0]!, { thumb_key: photoObjectKeys(ids[0]!).thumb });
    const w = world([half]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.summary.created, 1);
    assert.equal(w.rows.get(ids[0]!)?.width, 4096);
  });

  it("never points a photograph at a thumbnail that was not stored", async () => {
    const w = world([photo(ids[0]!), photo(ids[1]!)], {
      putObject: async (key) => {
        if (key.includes(ids[0]!)) throw new Error("storage");
      },
    });
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results.find((result) => result.id === ids[0])?.status, "failed");
    assert.equal(w.rows.get(ids[0]!)?.thumb_key, null);
    assert.equal(w.rows.get(ids[1]!)?.thumb_key, photoObjectKeys(ids[1]!).thumb);
  });

  it("carries on past a photograph that cannot be read or made, and says how many failed", async () => {
    const w = world(ids.map((id) => photo(id)), {
      encodeCopies: (bytes) => {
        if (bytes.byteLength === 1) throw new Error("not a picture");
        return { display: new Uint8Array(20), thumb: new Uint8Array(10), width: 100, height: 50 };
      },
    });
    w.objects.set(photoObjectKeys(ids[2]!).master, new Uint8Array([1]));
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.summary.failed, 1);
    assert.equal(outcome.summary.created, 2);
    assert.equal(w.rows.get(ids[2]!)?.thumb_key, null);
  });

  it("refuses a photograph whose stored master key is not the one built from its id, and reads nothing for it", async () => {
    const odd = photo(ids[0]!, { master_key: "photos/other/master.webp" });
    const w = world([odd]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results[0]?.status, "failed");
    assert.deepEqual(w.log, []);
  });

  it("backfills a photograph whose master is the lossless WebP kept from before, and one whose master is the JPEG", async () => {
    const old = photo(ids[0]!, { master_key: legacyMasterKey(ids[0]!) });
    const fresh = photo(ids[1]!, { master_key: photoObjectKeys(ids[1]!).master });
    const w = world([old, fresh]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.summary.created, 2);
    assert.ok(w.log.includes(`read ${legacyMasterKey(ids[0]!)}`));
    assert.ok(w.log.includes(`read ${photoObjectKeys(ids[1]!).master}`));
  });

  it("refuses a master key that is neither of the two built from the photograph's id", async () => {
    for (const bad of ["photos/other/master.jpg", `photos/${ids[0]}/master.png`, `photos/${ids[0]}/../master.jpg`]) {
      const w = world([photo(ids[0]!, { master_key: bad })]);
      const outcome = await backfillThumbnails(w.deps, { apply: true });
      assert.equal(outcome.results[0]?.status, "failed", bad);
      assert.deepEqual(w.log, [], bad);
    }
  });

  it("reports a failure when saving the row fails, and a second run completes it", async () => {
    let failing = true;
    const w = world([photo(ids[0]!)]);
    const save = w.deps.saveRow;
    w.deps.saveRow = async (id, values) => {
      if (failing) throw new Error("database");
      return save(id, values);
    };
    const first = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(first.summary.failed, 1);
    failing = false;
    const second = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(second.summary.created, 1);
    assert.equal(w.rows.get(ids[0]!)?.thumb_key, photoObjectKeys(ids[0]!).thumb);
  });
});

describe("the backfill report", () => {
  it("lists each photograph and a total, and holds nothing but ids, words and numbers", async () => {
    const w = world(ids.map((id) => photo(id)));
    w.objects.delete(photoObjectKeys(ids[2]!).master);
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    const lines = formatBackfillReport(outcome, { apply: false });
    const text = lines.join("\n");
    assert.match(text, /dry run/i);
    for (const id of ids) assert.ok(text.includes(id));
    assert.match(text, /would create 2/i);
    assert.match(text, /failed 1/i);
    assert.doesNotMatch(text, /https?:|secret|key=|token|authorization/i);
  });

  it("says plainly that nothing was written in a dry run, and that something was in a real one", async () => {
    const w = world([photo(ids[0]!)]);
    const dry = formatBackfillReport(await backfillThumbnails(w.deps, { apply: false }), { apply: false }).join("\n");
    assert.match(dry, /nothing was written/i);
    const real = formatBackfillReport(await backfillThumbnails(w.deps, { apply: true }), { apply: true }).join("\n");
    assert.doesNotMatch(real, /nothing was written/i);
    assert.match(real, /created 1/i);
  });
});

describe("the reason a photograph failed", () => {
  it("keeps a short, readable message", () => {
    assert.equal(safeReason(new Error("storage")), "Error: storage");
  });

  it("removes any address from the message, since an address can name the account or carry a signature", () => {
    const reason = safeReason(
      new Error("fetch failed for https://acct.r2.cloudflarestorage.com/bucket/photos/a/master.webp?X-Amz-Signature=abc123"),
    );
    assert.doesNotMatch(reason, /https?:|cloudflarestorage|X-Amz|abc123/);
    assert.match(reason, /fetch failed/);
  });

  it("removes anything that looks like a key or token, and cuts a long message short", () => {
    assert.doesNotMatch(safeReason(new Error("bad header Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig")), /eyJ|Bearer eyJ/);
    assert.ok(safeReason(new Error("x".repeat(500))).length <= 120);
  });

  it("copes with something that is not an error", () => {
    assert.equal(safeReason("boom"), "unknown");
    assert.equal(safeReason(undefined), "unknown");
  });
});
