import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, ids, openModerationDb } from "./moderation-fixture";

const folder = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const read = (path: string) => readFileSync(join(folder, path), "utf8");
const flags = read("migrations/20261207120000_suppress_vouch.sql");
const singleUpdate = read("migrations/20261209133000_single_photo_update.sql");
const migration = read("migrations/20261218200000_captain_review.sql");
const rollback = read("rollbacks/20261218200000_captain_review.down.sql");

let db: PGlite;

// The photographs' real state from the moderation fixture: highShot (captain's batch) and uploaderYear (captain's
// pass-out year) are held and the captain may see them; errorShot is held in another batch.
async function reset(captainReview: boolean) {
  await db.exec(`update photos set moderation_status = 'quarantined', deleted_at = null, deleted_by = null
    where id in ('${ids.highShot}', '${ids.errorShot}', '${ids.uploaderYear}')`);
  await db.exec(`update app_flags set enabled = ${captainReview} where key = 'captain_review'`);
}

const status = async (id: string) =>
  (await db.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [id])).rows[0]?.moderation_status;

// The guard's own refusal. Row-level-security refusals share the 42501 code, so the message is what tells them apart.
const guardRefusal = { code: "42501", message: expect.stringContaining("Only an admin can release a held photograph") };

const release = (user: string, id: string) => asUser(db, user, `update photos set moderation_status = 'clear' where id = $1`, [id]);

beforeAll(async () => {
  db = await openModerationDb();
  await db.exec(flags);
  await db.exec(singleUpdate);
  await db.exec(migration);
});

afterAll(async () => {
  await db?.close();
});

describe("the captain review setting in the database", () => {
  beforeEach(() => reset(false));

  it("is off to begin with, and is one row in the same table as the vouching setting", async () => {
    const rows = await db.query<{ key: string; enabled: boolean }>(`select key, enabled from app_flags order by key`);
    expect(rows.rows).toEqual([
      { key: "captain_review", enabled: false },
      { key: "vouching", enabled: false },
    ]);
    const fresh = await openModerationDb();
    await fresh.exec(flags);
    await fresh.exec(singleUpdate);
    await fresh.exec(migration);
    expect((await fresh.query<{ on: boolean }>(`select captain_review_enabled() as on`)).rows[0]?.on).toBe(false);
    await fresh.close();
  });

  it("is read through one function, which says off when the row is missing", async () => {
    expect((await db.query<{ on: boolean }>(`select captain_review_enabled() as on`)).rows[0]?.on).toBe(false);
    await db.exec(`update app_flags set enabled = true where key = 'captain_review'`);
    expect((await db.query<{ on: boolean }>(`select captain_review_enabled() as on`)).rows[0]?.on).toBe(true);
    await db.exec(`delete from app_flags where key = 'captain_review'`);
    expect((await db.query<{ on: boolean }>(`select captain_review_enabled() as on`)).rows[0]?.on).toBe(false);
    await db.exec(`insert into app_flags (key, enabled) values ('captain_review', false)`);
  });

  it("can be read by a signed-in member and by a visitor, but the table itself cannot", async () => {
    const member = await asUser<{ on: boolean }>(db, ids.uploaderA, `select captain_review_enabled() as on`);
    expect(member.rows[0]?.on).toBe(false);
    await db.exec("begin");
    await db.exec("set local role anon");
    const visitor = await db.query<{ on: boolean }>(`select captain_review_enabled() as on`);
    await db.exec("rollback");
    expect(visitor.rows[0]?.on).toBe(false);
    await expect(asUser(db, ids.captain, `select * from app_flags`)).rejects.toThrow();
  });
});

describe("a captain releasing a held photograph through the database, captain review off", () => {
  beforeEach(() => reset(false));

  it("is refused, with the insufficient-privilege code, and the photograph stays held", async () => {
    await expect(release(ids.captain, ids.highShot)).rejects.toMatchObject(guardRefusal);
    expect(await status(ids.highShot)).toBe("quarantined");
    await expect(release(ids.captain, ids.uploaderYear)).rejects.toMatchObject(guardRefusal);
    expect(await status(ids.uploaderYear)).toBe("quarantined");
  });

  it("is refused even when it is combined with a removal in one update", async () => {
    await expect(
      asUser(db, ids.captain, `update photos set moderation_status = 'clear', deleted_at = now(), deleted_by = $2 where id = $1`, [
        ids.highShot,
        ids.captain,
      ]),
    ).rejects.toMatchObject(guardRefusal);
    expect(await status(ids.highShot)).toBe("quarantined");
  });

  it("does not treat a removal as a release: the guard only watches an update that sets the status", async () => {
    const removal = asUser(db, ids.captain, `update photos set deleted_at = now(), deleted_by = $2 where id = $1`, [ids.highShot, ids.captain]);
    // The row rules refuse a direct removal (see soft-delete.integration.test.ts), but it is not the guard that refuses it, and the status is untouched.
    await removal.then(
      () => undefined,
      (error: Error) => expect(error.message).not.toContain("Only an admin can release"),
    );
    expect(await status(ids.highShot)).toBe("quarantined");
    const trigger = await db.query<{ def: string }>(`select pg_get_triggerdef(oid) as def from pg_trigger where tgname = 'photos_guard_release'`);
    expect(trigger.rows[0]?.def).toMatch(/BEFORE UPDATE OF moderation_status ON (public\.)?photos FOR EACH ROW/);
  });

  it("lets an admin release a held photograph from any batch", async () => {
    await release(ids.admin, ids.errorShot);
    await release(ids.admin, ids.highShot);
    expect(await status(ids.errorShot)).toBe("clear");
    expect(await status(ids.highShot)).toBe("clear");
  });

  it("still gives an alumnus no way to release anything, and a captain none outside their batch", async () => {
    await release(ids.uploaderA, ids.highShot);
    await release(ids.captain, ids.errorShot);
    expect(await status(ids.highShot)).toBe("quarantined");
    expect(await status(ids.errorShot)).toBe("quarantined");
  });
});

describe("a captain releasing a held photograph through the database, captain review on", () => {
  beforeEach(() => reset(true));

  it("is allowed in their own batch, as it was before the setting existed", async () => {
    await release(ids.captain, ids.highShot);
    await release(ids.captain, ids.uploaderYear);
    expect(await status(ids.highShot)).toBe("clear");
    expect(await status(ids.uploaderYear)).toBe("clear");
  });

  it("is still not allowed outside their batch, because the row rules still decide that", async () => {
    await release(ids.captain, ids.errorShot);
    expect(await status(ids.errorShot)).toBe("quarantined");
  });

  it("is refused again the moment the setting goes back off", async () => {
    await db.exec(`update app_flags set enabled = false where key = 'captain_review'`);
    await expect(release(ids.captain, ids.highShot)).rejects.toMatchObject(guardRefusal);
    expect(await status(ids.highShot)).toBe("quarantined");
  });
});

describe("what the guard leaves alone", () => {
  beforeEach(() => reset(false));

  it("lets the photo check, which writes with the service key and no member, set any status", async () => {
    await db.exec(`update photos set moderation_status = 'pending' where id = '${ids.highShot}'`);
    await db.exec(`update photos set moderation_status = 'clear' where id = '${ids.highShot}'`);
    expect(await status(ids.highShot)).toBe("clear");
    await db.exec(`update photos set moderation_status = 'quarantined' where id = '${ids.highShot}'`);
    expect(await status(ids.highShot)).toBe("quarantined");
  });

  it("lets whoever works in the SQL editor release a photograph by hand", async () => {
    await db.exec(`update photos set moderation_status = 'clear' where id = '${ids.errorShot}'`);
    expect(await status(ids.errorShot)).toBe("clear");
  });

  it("does not fire for a photograph that is already clear", async () => {
    await db.exec(`update photos set moderation_status = 'clear' where id = '${ids.highShot}'`);
    await asUser(db, ids.captain, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    expect(await status(ids.highShot)).toBe("clear");
  });
});

describe("the migration and its undo", () => {
  it("only adds: it deletes, truncates and rewrites no photograph, and leaves every row rule and policy alone", () => {
    const sql = migration.replace(/--.*$/gm, "").toLowerCase();
    expect(sql).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|drop\s+column|update\s+photos|drop\s+policy|create\s+policy|alter\s+policy)\b/);
    expect(sql).not.toMatch(/can_read_photo|search_photos|held_photos|photos_select|photos_moderate/);
    expect(sql).toMatch(/on conflict \(key\) do nothing/);
    expect(sql).toMatch(/create or replace function captain_review_enabled\(\)/);
    expect(sql).toMatch(/security definer/);
  });

  it("can be applied twice without changing a setting that was already switched on", async () => {
    await db.exec(`update app_flags set enabled = true where key = 'captain_review'`);
    await expect(db.exec(migration)).resolves.toBeDefined();
    expect((await db.query<{ enabled: boolean }>(`select enabled from app_flags where key = 'captain_review'`)).rows[0]?.enabled).toBe(true);
    await reset(false);
  });

  it("is undone completely by the undo script, which also runs twice without harm, and captains can release again", async () => {
    const undone = await openModerationDb();
    await undone.exec(flags);
    await undone.exec(singleUpdate);
    await undone.exec(migration);
    await undone.exec(rollback);
    await expect(undone.exec(rollback)).resolves.toBeDefined();
    const left = await undone.query<{ n: number }>(
      `select (select count(*) from pg_proc where proname in ('captain_review_enabled', 'guard_photo_release'))::int
            + (select count(*) from pg_trigger where tgname = 'photos_guard_release')::int
            + (select count(*) from app_flags where key = 'captain_review')::int as n`,
    );
    expect(left.rows[0]?.n).toBe(0);
    await asUser(undone, ids.captain, `update photos set moderation_status = 'clear' where id = $1`, [ids.highShot]);
    expect((await undone.query<{ moderation_status: string }>(`select moderation_status from photos where id = $1`, [ids.highShot])).rows[0]?.moderation_status).toBe("clear");
    await undone.close();
  });

  it("is an undo script, not a migration: it sits in the rollbacks folder, which the Supabase CLI never applies", () => {
    expect(rollback).toMatch(/Not a migration/);
    expect(rollback).toMatch(/drop trigger if exists photos_guard_release/);
  });
});
