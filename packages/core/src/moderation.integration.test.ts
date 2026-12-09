import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, ids, openModerationDb } from "./moderation-fixture";

let db: PGlite;

beforeAll(async () => {
  db = await openModerationDb();
});

afterAll(async () => {
  await db?.close();
});

describe("upload moderation boundary", () => {
  it("keeps a clear score in search and hides a high score or a thrown model error", async () => {
    const legacy = await db.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [
      ids.legacy,
    ]);
    expect(legacy.rows[0]?.moderation_status).toBe("clear");

    const listed = await asUser<{ id: string }>(db, ids.bystander, `select id from search_photos()`);
    expect(listed.rows.map((row) => row.id)).toEqual([ids.legacy, ids.clearShot, ids.undated]);

    const own = await asUser<{ id: string }>(db, ids.uploaderA, `select id from search_photos()`);
    expect(own.rows.map((row) => row.id)).toContain(ids.highShot);
    expect(own.rows.map((row) => row.id)).not.toContain(ids.errorShot);

    const captain = await asUser<{ id: string }>(db, ids.captain, `select id from search_photos()`);
    expect(captain.rows.map((row) => row.id)).toEqual(expect.arrayContaining([ids.highShot, ids.uploaderYear, ids.legacy]));
    expect(captain.rows.map((row) => row.id)).not.toContain(ids.errorShot);
  });

  it("rejects an insert that skips the pending status", async () => {
    const sneaking = "00000000-0000-4000-8000-0000000000e1";
    await expect(
      asUser(
        db,
        ids.uploaderA,
        `insert into photos (
          id, uploader_id, display_key, master_key, moderation_status, created_at
        ) values ($1, $2, $3, $4, 'clear', now())`,
        [sneaking, ids.uploaderA, `photos/${sneaking}/display.webp`, `photos/${sneaking}/master.webp`],
      ),
    ).rejects.toThrow();
  });
});

describe("review access", () => {
  it("shows every held row to an admin, a captain's year only, and an empty list to an alumnus", async () => {
    const admin = await asUser<{ id: string }>(db, ids.admin, `select id from held_photos()`);
    expect(admin.rows.map((row) => row.id)).toEqual([ids.highShot, ids.errorShot, ids.uploaderYear]);

    const captain = await asUser<{ id: string }>(db, ids.captain, `select id from held_photos()`);
    expect(captain.rows.map((row) => row.id)).toEqual([ids.highShot, ids.uploaderYear]);

    const alumnus = await asUser<{ id: string }>(db, ids.uploaderA, `select id from held_photos()`);
    expect(alumnus.rows).toEqual([]);
  });

  it("lets the uploader read their own held row and nobody else's", async () => {
    const own = await asUser<{ id: string }>(db, ids.uploaderA, `select id from photos where id = $1`, [ids.highShot]);
    const other = await asUser<{ id: string }>(db, ids.uploaderA, `select id from photos where id = $1`, [ids.errorShot]);
    const stranger = await asUser<{ id: string }>(db, ids.bystander, `select id from photos where id = $1`, [ids.highShot]);
    expect(own.rows.map((row) => row.id)).toEqual([ids.highShot]);
    expect(other.rows).toEqual([]);
    expect(stranger.rows).toEqual([]);
  });

  it("lets a captain or an admin allow a held photograph from their year", async () => {
    await asUser(db, ids.captain, `update photos set moderation_status = 'clear' where id = $1`, [ids.errorShot]);
    await asUser(db, ids.captain, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    const outside = await db.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [
      ids.errorShot,
    ]);
    const allowed = await db.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [
      ids.highShot,
    ]);
    expect(outside.rows[0]?.moderation_status).toBe("quarantined");
    expect(allowed.rows[0]?.moderation_status).toBe("clear");
    await db.query(`update photos set moderation_status = 'quarantined' where id = $1`, [ids.highShot]);
  });
});
