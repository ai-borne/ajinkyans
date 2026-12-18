import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, ids, openModerationDb } from "./moderation-fixture";
import type { CoreClient } from "./queries";
import { removePhoto } from "./remove-photo";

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

  it("does not let an uploader remove their own photograph: the row rules never gave them that", async () => {
    expect(await remove(ids.uploaderC)).toBeNull();
    expect(await deletedBy()).toBeNull();
  });

  it("lets a captain remove a photograph with no batch when its uploader passed out in their year", async () => {
    expect(await remove(ids.captain, ids.uploaderYear)).toBe(ids.uploaderYear);
    await db.query(`update photos set deleted_at = null, deleted_by = null where id = $1`, [ids.uploaderYear]);
  });

  it("is final: nobody can bring a removed photograph back through it, or re-stamp it with a later time or another name", async () => {
    const stamp = async () => (await db.query(`select deleted_at, deleted_by from photos where id = $1`, [removed])).rows[0];
    expect(await remove(ids.admin)).toBe(removed);
    const first = await stamp();
    expect(await remove(ids.captain)).toBeNull();
    expect(await remove(ids.admin)).toBeNull();
    const restore = await asUser(db, ids.admin, `update photos set deleted_at = null, deleted_by = null where id = $1 returning id`, [removed]);
    expect(restore.rows).toHaveLength(0);
    expect(await stamp()).toEqual(first);
  });

  it("removes nothing for a member who is not vouched, an admin or a captain, or when no member is signed in behind the call", async () => {
    for (const who of [ids.admin, ids.captain]) {
      await db.exec(`update profiles set status = 'pending' where id = '${who}'`);
      try {
        expect(await remove(who)).toBeNull();
      } finally {
        await db.exec(`update profiles set status = 'vouched' where id = '${who}'`);
      }
    }
    expect(await remove("")).toBeNull();
    expect(await deletedBy()).toBeNull();
  });

  it("holds the line in the update rule itself too: even with removed rows made visible, an admin cannot bring one back", async () => {
    expect(await remove(ids.admin)).toBe(removed);
    await db.exec(`create policy zz_visible on photos for select to authenticated using (true)`);
    try {
      const back = await asUser(db, ids.admin, `update photos set deleted_at = null, deleted_by = null where id = $1 returning id`, [removed]);
      expect(back.rows).toHaveLength(0);
    } finally {
      await db.exec(`drop policy zz_visible on photos`);
    }
    expect(await deletedBy()).toBe(ids.admin);
  });

  it("cannot be fooled by a look-alike of the captains table that a member makes for themselves", async () => {
    await db.exec("begin");
    try {
      await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [ids.bystander]);
      await db.exec("set local role authenticated");
      await db.exec(`create temp table batch_captains (passout_year integer, profile_id uuid)`);
      await db.query(`insert into pg_temp.batch_captains values (1998, $1)`, [ids.bystander]);
      const answer = await db.query<{ remove_photo: string | null }>(`select remove_photo($1) as remove_photo`, [removed]);
      expect(answer.rows[0]?.remove_photo).toBeNull();
    } finally {
      await db.exec("rollback");
    }
    expect(await deletedBy()).toBeNull();
  });

  it("is built so it cannot be hijacked: remove_photo runs with the owner's rights, the shared rule with the caller's, both with no search path", async () => {
    const rows = await db.query(
      `select proname, prosecdef, proconfig from pg_proc where proname in ('remove_photo', 'can_moderate_photo') order by proname`,
    );
    expect(rows.rows).toEqual([
      { proname: "can_moderate_photo", prosecdef: false, proconfig: ['search_path=""'] },
      { proname: "remove_photo", prosecdef: true, proconfig: ['search_path=""'] },
    ]);
  });

  it("can be run by signed-in members only: not by the public, not by anon", async () => {
    const rows = await db.query<Record<string, boolean | string>>(
      `select proname,
              has_function_privilege('anon', oid, 'execute') as anon,
              has_function_privilege('authenticated', oid, 'execute') as authenticated,
              exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', proowner))) where grantee = 0) as everyone
       from pg_proc where proname in ('remove_photo', 'can_moderate_photo') order by proname`,
    );
    expect(rows.rows).toEqual([
      { proname: "can_moderate_photo", anon: false, authenticated: true, everyone: false },
      { proname: "remove_photo", anon: false, authenticated: true, everyone: false },
    ]);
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
    expect(statements.match(/\bupdate\s+public\.photos\b/gi)).toHaveLength(1);
    expect(statements.match(/\bupdate\s/gi)).toHaveLength(1);
    // The policy is altered in place, never dropped, and its WITH CHECK part is not mentioned.
    expect(statements).toMatch(/alter policy photos_moderate on public\.photos\s+using/i);
    expect(statements).not.toMatch(/drop policy|create policy|with check|moderation_status/i);
  });
});

// The app's own removePhoto(), the one the delete route calls, run against the real function: a client that sends the call
// to the database as the signed-in member, the way the app's client does.
const asMember = (who: string) =>
  ({
    rpc: async (name: string, args: { p_photo_id: string }) => {
      if (name !== "remove_photo") throw new Error(`the app asked for ${name}`);
      try {
        const answer = await asUser<{ remove_photo: string | null }>(db, who, `select remove_photo($1) as remove_photo`, [args.p_photo_id]);
        return { data: answer.rows[0]?.remove_photo ?? null, error: null };
      } catch (error) {
        return { data: null, error: { message: String(error) } };
      }
    },
  }) as unknown as CoreClient;

describe("the app's removePhoto() against the real function", () => {
  it("is done for an admin and a captain, and the photograph is recorded as removed by them", async () => {
    expect(await removePhoto(asMember(ids.captain), removed)).toEqual({ ok: true });
    expect(await deletedBy()).toBe(ids.captain);
  });

  it("is refused, and removes nothing, for a member who may not, and for a photograph that is already removed", async () => {
    expect(await removePhoto(asMember(ids.bystander), removed)).toEqual({ ok: false, reason: "refused" });
    expect(await removePhoto(asMember(ids.uploaderC), removed)).toEqual({ ok: false, reason: "refused" });
    expect(await deletedBy()).toBeNull();
    expect(await removePhoto(asMember(ids.admin), removed)).toEqual({ ok: true });
    expect(await removePhoto(asMember(ids.admin), removed)).toEqual({ ok: false, reason: "refused" });
  });

  it("has failed, and removes nothing, when the id is not an id", async () => {
    expect(await removePhoto(asMember(ids.admin), "not-an-id")).toEqual({ ok: false, reason: "failed" });
    expect(await deletedBy()).toBeNull();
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
