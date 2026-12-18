import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoObjectKeys, legacyDisplayKey } from "./r2.ts";
import {
  backfillThumbnails,
  formatBackfillReport,
  safeReason,
  type BackfillDeps,
  type BackfillPhoto,
  type BackfillSave,
} from "./thumbnail-backfill.ts";

const ids = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
  "00000000-0000-4000-8000-000000000003",
];

function photo(id: string, extra: Partial<BackfillPhoto> = {}): BackfillPhoto {
  return {
    id,
    display_key: legacyDisplayKey(id),
    master_key: photoObjectKeys(id).master,
    thumb_key: null,
    width: null,
    height: null,
    ...extra,
  };
}

// A small stand-in for the database and the bucket, so a run can be repeated and watched.
function world(initial: BackfillPhoto[], overrides: Partial<BackfillDeps> = {}) {
  const rows = new Map(initial.map((row) => [row.id, { ...row }]));
  const objects = new Map<string, Uint8Array>();
  const sizes = new Map<string, number>();
  for (const row of initial) {
    objects.set(row.master_key, new Uint8Array([9, 9, 9, 9]));
    sizes.set(row.display_key, 2_500_000);
  }
  const log: string[] = [];
  const deps: BackfillDeps = {
    listPhotos: async () => [...rows.values()].map((row) => ({ ...row })),
    readObject: async (key) => {
      log.push(`read ${key}`);
      return objects.get(key) ?? null;
    },
    objectSize: async (key) => sizes.get(key) ?? null,
    encodeThumbnail: () => ({ thumb: new Uint8Array(30_000), width: 4096, height: 3072 }),
    putObject: async (key, bytes) => {
      log.push(`put ${key}`);
      objects.set(key, bytes);
    },
    saveRow: async (id: string, values: BackfillSave) => {
      log.push(`save ${id}`);
      const row = rows.get(id);
      if (row) Object.assign(row, values);
    },
    ...overrides,
  };
  return { deps, rows, objects, log };
}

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

  it("reports the sizes of the files, so the choice about display files can be made with real numbers", async () => {
    const w = world([photo(ids[0]!)]);
    const outcome = await backfillThumbnails(w.deps, { apply: false });
    const result = outcome.results[0];
    assert.equal(result?.status, "would-create");
    assert.equal(result?.thumbBytes, 30_000);
    assert.equal(result?.displayBytes, 2_500_000);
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

  it("leaves the master and the display file alone", async () => {
    const w = world([photo(ids[0]!)]);
    await backfillThumbnails(w.deps, { apply: true });
    const puts = w.log.filter((line) => line.startsWith("put "));
    assert.deepEqual(puts, [`put ${photoObjectKeys(ids[0]!).thumb}`]);
    assert.equal(w.rows.get(ids[0]!)?.display_key, legacyDisplayKey(ids[0]!));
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
    const done = photo(ids[0]!, { thumb_key: photoObjectKeys(ids[0]!).thumb, width: 3000, height: 2000 });
    const w = world([done, photo(ids[1]!)]);
    const outcome = await backfillThumbnails(w.deps, { apply: true });
    assert.equal(outcome.results.find((result) => result.id === ids[0])?.status, "skipped");
    assert.equal(outcome.summary.created, 1);
    assert.deepEqual(w.log.filter((line) => line.includes(ids[0]!)), []);
  });

  it("finishes a photograph that has a thumbnail key but no size", async () => {
    const half = photo(ids[0]!, { thumb_key: photoObjectKeys(ids[0]!).thumb });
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
      encodeThumbnail: (bytes) => {
        if (bytes.byteLength === 1) throw new Error("not a picture");
        return { thumb: new Uint8Array(10), width: 100, height: 50 };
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
