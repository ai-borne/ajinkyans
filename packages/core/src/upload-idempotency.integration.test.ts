import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asMember, openCaptainWorld, people, shots } from "./former-captain-fixture";
import { asUser, ids, openModerationDb } from "./moderation-fixture";

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../supabase/migrations/20261217120000_upload_idempotency.sql",
);
const migration = readFileSync(migrationPath, "utf8");

const keyA = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const keyB = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const KEY_INDEX = "photos_uploader_upload_key_key";
const DUPLICATE = "23505";

let db: PGlite;
let rowsBefore: { id: string; moderation_status: string }[];

async function insertAs(userId: string, photoId: string, key: string | null) {
  return asUser(
    db,
    userId,
    `insert into photos (id, uploader_id, display_key, master_key, upload_key, moderation_status, created_at)
     values ($1, $2, $3, $4, $5, 'pending', now())`,
    [photoId, userId, `photos/${photoId}/display.webp`, `photos/${photoId}/master.webp`, key],
  );
}

function newId(suffix: number) {
  return `00000000-0000-4000-8000-0000000f${String(suffix).padStart(4, "0")}`;
}

beforeAll(async () => {
  db = await openModerationDb();
  const before = await db.query<{ id: string; moderation_status: string }>(
    `select id, moderation_status from photos order by id`,
  );
  rowsBefore = before.rows;
  await db.exec(migration);
});

afterAll(async () => {
  await db?.close();
});

describe("the upload key migration on rows that already exist", () => {
  it("keeps every existing photograph exactly as it was, with no key", async () => {
    const after = await db.query<{ id: string; moderation_status: string; upload_key: string | null }>(
      `select id, moderation_status, upload_key from photos order by id`,
    );
    expect(after.rows.map(({ id, moderation_status }) => ({ id, moderation_status }))).toEqual(rowsBefore);
    expect(after.rows.every((row) => row.upload_key === null)).toBe(true);
    expect(rowsBefore.length).toBeGreaterThan(3);
  });

  it("is only additive: it never deletes, rewrites, or tightens existing data", () => {
    const sql = migration.replace(/--.*$/gm, "").toLowerCase();
    expect(sql).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|drop\s+column|update\s+photos)\b/);
    expect(sql).not.toMatch(/set\s+not\s+null/);
    expect(sql).toMatch(/add column (if not exists )?upload_key uuid;/);
  });

  it("runs twice without error, so a repeated apply is harmless", async () => {
    await expect(db.exec(migration)).resolves.toBeDefined();
  });
});

describe("one upload key can be saved only once for one uploader", () => {
  it("lets the first save through and refuses the same key again, naming the rule that fired", async () => {
    await insertAs(ids.uploaderA, newId(1), keyA);
    const error = await insertAs(ids.uploaderA, newId(2), keyA).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: DUPLICATE });
    expect(String((error as Error).message)).toContain(KEY_INDEX);
    const saved = await db.query(`select id from photos where upload_key = $1`, [keyA]);
    expect(saved.rows).toHaveLength(1);
  });

  it("lets a different uploader use the same key, so keys cannot be used to probe another member", async () => {
    await insertAs(ids.uploaderB, newId(3), keyA);
    const owners = await db.query<{ uploader_id: string }>(
      `select uploader_id from photos where upload_key = $1 order by uploader_id`,
      [keyA],
    );
    expect(owners.rows.map((row) => row.uploader_id)).toEqual([ids.uploaderA, ids.uploaderB]);
  });

  it("lets one uploader save many photographs that have no key", async () => {
    await insertAs(ids.uploaderC, newId(4), null);
    await insertAs(ids.uploaderC, newId(5), null);
    const count = await db.query<{ total: string }>(
      `select count(*) as total from photos where uploader_id = $1 and upload_key is null and id in ($2, $3)`,
      [ids.uploaderC, newId(4), newId(5)],
    );
    expect(Number(count.rows[0]?.total)).toBe(2);
  });

  it("finds the saved photograph for its own uploader, even while it is still held", async () => {
    const found = await asUser<{ id: string; moderation_status: string }>(
      db,
      ids.uploaderA,
      `select id, moderation_status from photos where uploader_id = $1 and upload_key = $2`,
      [ids.uploaderA, keyA],
    );
    expect(found.rows).toEqual([{ id: newId(1), moderation_status: "pending" }]);
  });

  it("does not let another member see that someone else's photograph exists by its key", async () => {
    const seen = await asUser(
      db,
      ids.bystander,
      `select id from photos where uploader_id = $1 and upload_key = $2`,
      [ids.uploaderA, keyA],
    );
    expect(seen.rows).toEqual([]);
  });

  it("keeps a removed photograph's key taken, so a retry cannot bring a removed photograph back", async () => {
    await insertAs(ids.uploaderA, newId(6), keyB);
    await db.query(`update photos set deleted_at = now() where id = $1`, [newId(6)]);
    const hidden = await asUser(db, ids.uploaderA, `select id from photos where upload_key = $1`, [keyB]);
    expect(hidden.rows).toEqual([]);
    await expect(insertAs(ids.uploaderA, newId(7), keyB)).rejects.toMatchObject({ code: DUPLICATE });
  });
});

describe("a saved key cannot be changed", () => {
  it("refuses a change by an admin, who is allowed to moderate the photograph", async () => {
    await expect(
      asUser(db, ids.admin, `update photos set upload_key = $1 where id = $2`, [keyB, ids.highShot]),
    ).rejects.toThrow(/upload key cannot be changed/);
  });

  // Until Phase 4 this was a captain who could moderate the photograph. A former captain cannot reach the row at all.
  it("leaves a former batch captain unable to touch the key of a photograph in their old batch", async () => {
    const world = await openCaptainWorld({ migrated: true });
    try {
      // Refused or reaching no row: either way the key stays unset.
      const tried = asMember(world, people.captainA, `update public.photos set upload_key = $1 where id = $2`, [keyB, shots.clearInA]);
      await tried.then((result) => expect(result.affectedRows).toBe(0), (error: unknown) => expect(error).toMatchObject({ code: "42501" }));
      const row = await world.query<{ upload_key: string | null }>(`select upload_key from public.photos where id = $1`, [shots.clearInA]);
      expect(row.rows[0]?.upload_key).toBeNull();
    } finally {
      await world.close();
    }
  }, 120_000);

  it("refuses a change from the database side as well, and still allows moderation", async () => {
    await expect(db.query(`update photos set upload_key = $1 where id = $2`, [keyB, newId(1)])).rejects.toThrow(
      /upload key cannot be changed/,
    );
    await asUser(db, ids.admin, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    const row = await db.query<{ moderation_status: string; upload_key: string | null }>(
      `select moderation_status, upload_key from photos where id = $1`,
      [ids.highShot],
    );
    expect(row.rows[0]).toEqual({ moderation_status: "clear", upload_key: null });
  });

  it("does not leave the trigger function callable by members", async () => {
    await expect(asUser(db, ids.uploaderA, `select enforce_upload_key_immutable()`)).rejects.toThrow();
  });
});
