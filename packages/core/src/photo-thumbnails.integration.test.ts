import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, ids, openModerationDb } from "./moderation-fixture";

const folder = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const migration = readFileSync(join(folder, "migrations/20261218120000_photo_thumbnails.sql"), "utf8");
const rollback = readFileSync(join(folder, "rollbacks/20261218120000_photo_thumbnails.down.sql"), "utf8");

// The test database is a small copy of the schema. These two rules are copied from 20261206120000_schema.sql
// so the migration is tried against the rule it changes, not a database that never had it.
const originalKeyRules = `
  alter table photos add constraint photos_display_key check (display_key = 'photos/' || id::text || '/display.webp');
  alter table photos add constraint photos_master_key check (master_key = 'photos/' || id::text || '/master.webp');
`;

const CHECK = "23514";

let db: PGlite;
let rowsBefore: Record<string, unknown>[];

const photoId = (n: number) => `00000000-0000-4000-8000-0000000e${String(n).padStart(4, "0")}`;

async function insertRaw(id: string, extra: { thumb?: string | null; width?: number | null; height?: number | null; display?: string }) {
  return db.query(
    `insert into photos (id, uploader_id, display_key, master_key, thumb_key, width, height, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, now())`,
    [
      id,
      ids.uploaderA,
      extra.display ?? `photos/${id}/display.jpg`,
      `photos/${id}/master.webp`,
      extra.thumb === undefined ? `photos/${id}/thumb.jpg` : extra.thumb,
      extra.width === undefined ? 4096 : extra.width,
      extra.height === undefined ? 3072 : extra.height,
    ],
  );
}

async function refused(run: () => Promise<unknown>, constraint: string) {
  const error = await run().catch((caught: unknown) => caught);
  expect(error).toMatchObject({ code: CHECK });
  expect(String((error as Error).message)).toContain(constraint);
}

async function columnNames() {
  const result = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_name = 'photos'`,
  );
  return result.rows.map((row) => row.column_name);
}

async function constraintNames() {
  const result = await db.query<{ conname: string }>(`select conname from pg_constraint where conrelid = 'photos'::regclass`);
  return result.rows.map((row) => row.conname);
}

beforeAll(async () => {
  db = await openModerationDb();
  await db.exec(originalKeyRules);
  rowsBefore = (
    await db.query<Record<string, unknown>>(`select id, display_key, master_key, moderation_status from photos order by id`)
  ).rows;
  await db.exec(migration);
});

afterAll(async () => {
  await db?.close();
});

describe("the thumbnail migration on photographs that already exist", () => {
  it("keeps every existing photograph exactly as it was, with no thumbnail and no size yet", async () => {
    const same = await db.query<Record<string, unknown>>(
      `select id, display_key, master_key, moderation_status from photos order by id`,
    );
    expect(same.rows.length).toBeGreaterThan(3);
    expect(same.rows).toEqual(rowsBefore);
    const added = await db.query<{ thumb_key: string | null; width: number | null; height: number | null }>(
      `select thumb_key, width, height from photos`,
    );
    expect(added.rows.every((row) => row.thumb_key === null && row.width === null && row.height === null)).toBe(true);
  });

  it("only adds: it deletes, truncates and rewrites nothing", () => {
    const sql = migration.replace(/--.*$/gm, "").toLowerCase();
    expect(sql).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|drop\s+column|update\s+photos)\b/);
    expect(sql).not.toMatch(/set\s+not\s+null/);
    expect(sql).toMatch(/add column if not exists thumb_key text/);
    expect(sql).toMatch(/add column if not exists width integer/);
    expect(sql).toMatch(/add column if not exists height integer/);
  });

  it("can be applied twice, so a repeated apply is harmless", async () => {
    await expect(db.exec(migration)).resolves.toBeDefined();
    expect(await columnNames()).toEqual(expect.arrayContaining(["thumb_key", "width", "height"]));
  });
});

describe("the thumbnail key rule", () => {
  it("accepts the key built from the photograph's id, and no key at all", async () => {
    await insertRaw(photoId(1), {});
    await insertRaw(photoId(2), { thumb: null, width: null, height: null });
    const saved = await db.query<{ thumb_key: string | null }>(`select thumb_key from photos where id = $1`, [photoId(1)]);
    expect(saved.rows[0]?.thumb_key).toBe(`photos/${photoId(1)}/thumb.jpg`);
  });

  it("refuses a key built from another photograph, another type, or a path that climbs out", async () => {
    const bad = [
      `photos/${photoId(99)}/thumb.jpg`,
      `photos/${photoId(3)}/thumb.png`,
      `photos/${photoId(3)}/thumb.jpg.html`,
      `photos/${photoId(3)}/../${photoId(1)}/thumb.jpg`,
      `photos/${photoId(3)}/display.jpg`,
      "",
    ];
    for (const thumb of bad) await refused(() => insertRaw(photoId(3), { thumb }), "photos_thumb_key");
  });
});

describe("the width and height rules", () => {
  it("accepts positive sizes and refuses zero or negative ones", async () => {
    await insertRaw(photoId(10), { width: 1, height: 1 });
    await refused(() => insertRaw(photoId(11), { width: 0, height: 100 }), "photos_width_positive");
    await refused(() => insertRaw(photoId(11), { width: 100, height: 0 }), "photos_height_positive");
    await refused(() => insertRaw(photoId(11), { width: -5, height: 100 }), "photos_width_positive");
    await refused(() => insertRaw(photoId(11), { width: 100, height: -5 }), "photos_height_positive");
  });

  it("keeps the two together: both saved or both missing", async () => {
    await refused(() => insertRaw(photoId(12), { width: 100, height: null }), "photos_size_together");
    await refused(() => insertRaw(photoId(12), { width: null, height: 100 }), "photos_size_together");
  });
});

describe("the display key rule after the display copy became a JPEG", () => {
  it("accepts the JPEG display file and still accepts the lossless one the 15 saved photographs use", async () => {
    await insertRaw(photoId(20), { display: `photos/${photoId(20)}/display.jpg` });
    await insertRaw(photoId(21), { display: `photos/${photoId(21)}/display.webp` });
  });

  it("still refuses any other type, another photograph's file, or a path that climbs out", async () => {
    for (const display of [
      `photos/${photoId(22)}/display.png`,
      `photos/${photoId(22)}/display.html`,
      `photos/${photoId(99)}/display.jpg`,
      `photos/${photoId(22)}/../x/display.jpg`,
    ]) {
      await refused(() => insertRaw(photoId(22), { display }), "photos_display_key");
    }
  });

  it("does not loosen the master rule", async () => {
    await refused(
      () =>
        db.query(
          `insert into photos (id, uploader_id, display_key, master_key, created_at) values ($1, $2, $3, $4, now())`,
          [photoId(23), ids.uploaderA, `photos/${photoId(23)}/display.jpg`, `photos/${photoId(23)}/master.jpg`],
        ),
      "photos_master_key",
    );
  });
});

describe("a member saving and reading a photograph with a thumbnail", () => {
  it("lets an uploader save the three new columns and read them back", async () => {
    const id = photoId(30);
    await asUser(
      db,
      ids.uploaderA,
      `insert into photos (id, uploader_id, display_key, master_key, thumb_key, width, height, moderation_status, created_at)
       values ($1, $2, $3, $4, $5, 4096, 3072, 'pending', now())`,
      [id, ids.uploaderA, `photos/${id}/display.jpg`, `photos/${id}/master.webp`, `photos/${id}/thumb.jpg`],
    );
    const seen = await asUser<{ thumb_key: string; width: number; height: number }>(
      db,
      ids.uploaderA,
      `select thumb_key, width, height from photos where id = $1`,
      [id],
    );
    expect(seen.rows).toEqual([{ thumb_key: `photos/${id}/thumb.jpg`, width: 4096, height: 3072 }]);
  });

  it("keeps the visibility rules: a stranger still cannot see the held photograph or its thumbnail key", async () => {
    const id = photoId(30);
    const seen = await asUser(db, ids.bystander, `select thumb_key from photos where id = $1`, [id]);
    expect(seen.rows).toEqual([]);
  });

  it("leaves the search results exactly as they were", async () => {
    const result = await asUser<Record<string, unknown>>(
      db,
      ids.uploaderA,
      `select * from search_photos(null, null, null, null, null, null, null, null, 5)`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["thumb_key"]));
      expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["width"]));
    }
  });
});

describe("rolling the thumbnail migration back", () => {
  let rollbackDb: PGlite;

  async function fresh(withJpegDisplay: boolean) {
    const copy = await openModerationDb();
    await copy.exec(originalKeyRules);
    await copy.exec(migration);
    const id = photoId(40);
    await copy.query(
      `insert into photos (id, uploader_id, display_key, master_key, thumb_key, width, height, created_at)
       values ($1, $2, $3, $4, $5, 4096, 3072, now())`,
      [
        id,
        ids.uploaderA,
        `photos/${id}/display.${withJpegDisplay ? "jpg" : "webp"}`,
        `photos/${id}/master.webp`,
        `photos/${id}/thumb.jpg`,
      ],
    );
    return copy;
  }

  it("removes the new columns and rules, keeps every photograph, and restores the strict display rule", async () => {
    rollbackDb = await fresh(false);
    const before = (await rollbackDb.query(`select count(*)::int as n from photos`)).rows[0] as { n: number };
    await rollbackDb.exec(rollback);
    const columns = (
      await rollbackDb.query<{ column_name: string }>(
        `select column_name from information_schema.columns where table_name = 'photos'`,
      )
    ).rows.map((row) => row.column_name);
    for (const gone of ["thumb_key", "width", "height"]) expect(columns).not.toContain(gone);
    const rules = (await rollbackDb.query<{ conname: string }>(`select conname from pg_constraint where conrelid = 'photos'::regclass`)).rows.map(
      (row) => row.conname,
    );
    for (const gone of ["photos_thumb_key", "photos_width_positive", "photos_height_positive", "photos_size_together"]) {
      expect(rules).not.toContain(gone);
    }
    expect(rules).toEqual(expect.arrayContaining(["photos_display_key", "photos_master_key"]));
    const after = (await rollbackDb.query(`select count(*)::int as n from photos`)).rows[0] as { n: number };
    expect(after.n).toBe(before.n);
    const refusedJpeg = await rollbackDb
      .query(
        `insert into photos (id, uploader_id, display_key, master_key, created_at) values ($1, $2, $3, $4, now())`,
        [photoId(41), ids.uploaderA, `photos/${photoId(41)}/display.jpg`, `photos/${photoId(41)}/master.webp`],
      )
      .catch((caught: unknown) => caught);
    expect(refusedJpeg).toMatchObject({ code: CHECK });
    await rollbackDb.close();
  });

  it("keeps the wider display rule, rather than failing, when a photograph already has a JPEG display file", async () => {
    rollbackDb = await fresh(true);
    await expect(rollbackDb.exec(rollback)).resolves.toBeDefined();
    const kept = (await rollbackDb.query(`select display_key from photos where id = $1`, [photoId(40)])).rows[0] as { display_key: string };
    expect(kept.display_key).toBe(`photos/${photoId(40)}/display.jpg`);
    await rollbackDb.close();
  });

  it("can be run twice, and can be followed by the migration again", async () => {
    rollbackDb = await fresh(false);
    await rollbackDb.exec(rollback);
    await expect(rollbackDb.exec(rollback)).resolves.toBeDefined();
    await expect(rollbackDb.exec(migration)).resolves.toBeDefined();
    await rollbackDb.close();
  });

  it("leaves the live test database unchanged, because it ran on copies", async () => {
    expect(await columnNames()).toEqual(expect.arrayContaining(["thumb_key", "width", "height"]));
    expect(await constraintNames()).toContain("photos_thumb_key");
  });

  it("only removes what the migration added", () => {
    const sql = rollback.replace(/--.*$/gm, "").toLowerCase();
    expect(sql).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|update\s+photos)\b/);
    expect(sql).toMatch(/drop column if exists thumb_key/);
    expect(sql).toMatch(/drop column if exists width/);
    expect(sql).toMatch(/drop column if exists height/);
  });
});
