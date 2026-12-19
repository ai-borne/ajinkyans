import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { idsOf, openCaptainWorld, people, shots, statusOf } from "./former-captain-fixture";
import { asUser, ids, openModerationDb } from "./moderation-fixture";

let db: PGlite;
let world: PGlite;

beforeAll(async () => {
  [db, world] = await Promise.all([openModerationDb(), openCaptainWorld({ migrated: true })]);
}, 120_000);

afterAll(async () => {
  await Promise.all([db?.close(), world?.close()]);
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
  it("shows every held row to an admin and an empty list to an alumnus", async () => {
    const admin = await asUser<{ id: string }>(db, ids.admin, `select id from held_photos()`);
    expect(admin.rows.map((row) => row.id)).toEqual([ids.highShot, ids.errorShot, ids.uploaderYear]);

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

  it("lets an admin allow a held photograph, and nobody else", async () => {
    await asUser(db, ids.uploaderA, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    await asUser(db, ids.bystander, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    const refused = await db.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [ids.highShot]);
    expect(refused.rows[0]?.moderation_status).toBe("quarantined");
    await asUser(db, ids.admin, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    const allowed = await db.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [ids.highShot]);
    expect(allowed.rows[0]?.moderation_status).toBe("clear");
    await db.query(`update photos set moderation_status = 'quarantined' where id = $1`, [ids.highShot]);
  });
});

// These were captain cases until Phase 4. On the real migrations, a former captain reviews nothing: their search and
// their review list are a vouched member's, and they cannot allow a held photograph of their batch.
describe("review access for a former batch captain", () => {
  it("searches exactly what a vouched member searches, beside their own upload, and lists nothing for review", async () => {
    const member = await idsOf(world, people.member, `select id from public.search_photos()`);
    expect(await idsOf(world, people.captainA, `select id from public.search_photos()`)).toEqual([...member, shots.ownHeld].sort());
    expect(await idsOf(world, people.captainA, `select id from public.held_photos()`)).toEqual([]);
  });

  it("cannot allow a held photograph from their batch or their pass-out year", async () => {
    for (const shot of [shots.heldInA, shots.heldByYear]) {
      await idsOf(world, people.captainA, `update public.photos set moderation_status = 'clear' where id = $1 returning id`, [shot]);
      expect((await statusOf(world, shot))?.s).toBe("quarantined");
    }
  });
});
