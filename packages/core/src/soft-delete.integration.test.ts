import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, ids, openModerationDb } from "./moderation-fixture";

// Removing a photograph sets deleted_at and deleted_by. THE FINDING: with the row rules as they stand, that update is
// refused for everyone, an admin and a captain included, with "new row violates row-level security policy". The first
// describe block pins the cause. The rest tests the fix: remove_photo(), drafted in
// supabase/migrations/20261218220000_remove_photo.sql (not applied to Supabase) with its undo script.

const folder = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const read = (path: string) => readFileSync(join(folder, path), "utf8");
const migration = read("migrations/20261218220000_remove_photo.sql");
const rollback = read("rollbacks/20261218220000_remove_photo.down.sql");

let db: PGlite;

const removed = "00000000-0000-4000-8000-0000000000e1";
const bare = `update photos set deleted_at = now(), deleted_by = $2 where id = $1`;
const returning = `${bare} returning id`;
const refusal = { code: "42501", message: expect.stringContaining("new row violates row-level security policy") };

beforeAll(async () => {
  db = await openModerationDb();
});

afterAll(async () => {
  await db.close();
});

// A clear photograph in the captain's batch (1998), uploaded by someone else, put back before each test.
beforeEach(async () => {
  await db.query(`delete from photos where id = $1`, [removed]);
  await db.query(
    `insert into photos (id, uploader_id, display_key, master_key, batch_year, moderation_status, created_at)
     values ($1, $2, 'photos/e1/display.webp', 'photos/e1/master.webp', 1998, 'clear', '2024-03-01T00:00:00Z')`,
    [removed, ids.uploaderC],
  );
});

const deletedBy = async () =>
  (await db.query<{ deleted_by: string | null }>(`select deleted_by from photos where id = $1`, [removed])).rows[0]?.deleted_by;

const remove = (who: string, id = removed) =>
  asUser<{ remove_photo: string | null }>(db, who, `select remove_photo($1) as remove_photo`, [id]).then((r) => r.rows[0]?.remove_photo);

describe("the cause: removing by a direct update", () => {
  for (const [role, who] of [
    ["an admin", ids.admin],
    ["a batch captain", ids.captain],
  ] as const) {
    it(`is refused for ${role}, with a bare update or one that returns the row`, async () => {
      await expect(asUser(db, who, bare, [removed, who])).rejects.toMatchObject(refusal);
      await expect(asUser(db, who, returning, [removed, who])).rejects.toMatchObject(refusal);
      expect(await deletedBy()).toBeNull();
    });
  }

  it("is the select rule, not the update rule: the new row has to pass photos_select, and a removed photograph never does", async () => {
    await db.exec("begin");
    await db.exec(`create policy zz_proof on photos for select to authenticated using (true)`);
    await db.exec("commit");
    try {
      await asUser(db, ids.admin, bare, [removed, ids.admin]);
      expect(await deletedBy()).toBe(ids.admin);
    } finally {
      await db.exec(`drop policy zz_proof on photos`);
    }
  });
});

describe("remove_photo()", () => {
  beforeAll(async () => {
    await db.exec(migration);
  });

  for (const [role, who] of [
    ["an admin", ids.admin],
    ["a batch captain", ids.captain],
  ] as const) {
    it(`lets ${role} remove a photograph, recording who did it, and answers with its id`, async () => {
      expect(await remove(who)).toBe(removed);
      expect(await deletedBy()).toBe(who);
    });
  }

  it("lets a captain remove a held photograph in their batch too", async () => {
    expect(await remove(ids.captain, ids.highShot)).toBe(ids.highShot);
    await db.query(`update photos set deleted_at = null, deleted_by = null where id = $1`, [ids.highShot]);
  });

  it("removes nothing, and answers with nothing, for a member who is neither, or a captain outside their batch", async () => {
    expect(await remove(ids.bystander)).toBeNull();
    expect(await remove(ids.uploaderA)).toBeNull();
    expect(await remove(ids.captain, ids.errorShot)).toBeNull();
    expect(await deletedBy()).toBeNull();
  });

  it("removes nothing when the photograph is already removed or does not exist", async () => {
    expect(await remove(ids.admin)).toBe(removed);
    expect(await remove(ids.captain)).toBeNull();
    expect(await remove(ids.admin, "00000000-0000-4000-8000-0000000000ff")).toBeNull();
  });

  it("cannot be called by anyone who is not signed in", async () => {
    await db.exec("begin");
    try {
      await db.exec("set local role anon");
      await expect(db.query(`select remove_photo($1)`, [removed])).rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.exec("rollback");
    }
  });

  it("leaves the removed photograph hidden from every member, the remover included", async () => {
    await remove(ids.admin);
    const seen = await asUser(db, ids.admin, `select id from photos where id = $1`, [removed]);
    expect(seen.rows).toHaveLength(0);
  });

  it("keeps the update rule for releasing a held photograph exactly as it was: the same people, the same photographs", async () => {
    const release = (who: string, id: string) =>
      asUser(db, who, `update photos set moderation_status = 'clear' where id = $1 returning id`, [id]);
    await db.exec(`update photos set moderation_status = 'quarantined' where id in ('${ids.highShot}', '${ids.errorShot}')`);
    expect((await release(ids.captain, ids.highShot)).rows).toHaveLength(1);
    expect((await release(ids.captain, ids.errorShot)).rows).toHaveLength(0);
    expect((await release(ids.bystander, ids.errorShot)).rows).toHaveLength(0);
    expect((await release(ids.admin, ids.errorShot)).rows).toHaveLength(1);
  });

  it("only adds functions and re-points one policy's USING part, and touches no photograph", () => {
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|drop\s+column|insert\s+into)\b/i);
    // The only update is the one inside remove_photo(), which is the point of it.
    expect(statements.match(/\bupdate\s+photos\b/gi)).toHaveLength(1);
    // The policy is altered in place, never dropped, and its WITH CHECK part is not mentioned.
    expect(statements).toMatch(/alter policy photos_moderate on photos\s+using/i);
    expect(statements).not.toMatch(/drop policy|create policy|with check|moderation_status/i);
  });
});

describe("the undo script", () => {
  it("takes the functions out and puts the old row rule back, so removal is refused again and releasing still works", async () => {
    await db.exec(rollback);
    const left = await db.query(`select proname from pg_proc where proname in ('remove_photo', 'can_moderate_photo')`);
    expect(left.rows).toHaveLength(0);
    await expect(asUser(db, ids.admin, bare, [removed, ids.admin])).rejects.toMatchObject(refusal);
    await db.exec(`update photos set moderation_status = 'quarantined' where id = '${ids.highShot}'`);
    const released = await asUser(db, ids.admin, `update photos set moderation_status = 'clear' where id = $1 returning id`, [ids.highShot]);
    expect(released.rows).toHaveLength(1);
  });

  it("is safe to run twice, and the migration is safe to run again afterwards", async () => {
    await db.exec(rollback);
    await db.exec(migration);
    await db.exec(migration);
    expect(await remove(ids.admin)).toBe(removed);
  });
});
