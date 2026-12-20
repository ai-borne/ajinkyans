import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  census,
  idsOf,
  openCaptainWorld,
  people,
  removeCaptainsDown,
  removeCaptainsUp,
  shots,
} from "./former-captain-fixture";

// The removal is safe to run twice, stops without changing anything when the captain data does not add up, and is
// undone exactly by its rollback, after which it can be applied again.
const fns = ["can_read_photo", "search_photos", "held_photos", "guard_photo_release", "remove_photo", "can_moderate_photo",
  "appoint_captain", "captain_review_enabled"];
const definitions = async (db: PGlite) =>
  (await db.query(`select proname, pg_get_function_identity_arguments(oid) as args, pg_get_functiondef(oid) as def,
      (select array_agg(a::text order by a::text) from unnest(proacl) a) as acl from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by 1, 2`, [fns])).rows;
const rules = async (db: PGlite) =>
  (await db.query(`select tablename, policyname, cmd, roles::text, qual, with_check from pg_policies
      where schemaname = 'public' and tablename in ('photos', 'batch_captains') order by 1, 2`)).rows;
const grants = async (db: PGlite) =>
  (await db.query<{ grantee: string; privilege_type: string; column_name: string }>(`select grantee, privilege_type, column_name from information_schema.column_privileges
      where table_schema = 'public' and table_name = 'batch_captains' and grantee in ('anon', 'authenticated') order by 1, 2, 3`)).rows;
const seats = async (db: PGlite) => (await db.query(`select * from public.batch_captains order by passout_year`)).rows;
const flags = async (db: PGlite) => (await db.query(`select key, enabled from public.app_flags order by key`)).rows;
const security = async (db: PGlite) =>
  (await db.query(`select relrowsecurity, relforcerowsecurity from pg_class where oid = 'public.batch_captains'::regclass`)).rows;

let before: PGlite;
let twice: PGlite;
let undone: PGlite;
let broken: PGlite;

beforeAll(async () => {
  [before, twice, undone, broken] = await Promise.all([1, 2, 3, 4].map(() => openCaptainWorld({ migrated: false })));
  await twice.exec(removeCaptainsUp());
  await undone.exec(removeCaptainsUp());
  await undone.exec(removeCaptainsDown());
  await undone.exec(removeCaptainsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, twice, undone, broken].map((db) => db?.close()));
});

describe("running the migration a second time", () => {
  it("changes nothing: the same roles, photographs, tags, notices, functions and rules", async () => {
    const once = [await census(twice), await definitions(twice), await rules(twice)];
    await twice.exec(removeCaptainsUp());
    expect([await census(twice), await definitions(twice), await rules(twice)]).toEqual(once);
  });
});

describe("when the captain data does not add up", () => {
  it("stops before changing anything if a non-admin has the captain role but no seat", async () => {
    await broken.exec(`select set_config('ajinkyans.privileged', '1', false)`);
    await broken.query(`update public.profiles set role = 'captain' where id = $1`, [people.member]);
    const was = await census(broken);
    await expect(broken.exec(removeCaptainsUp())).rejects.toThrow(/captain/i);
    expect(await census(broken)).toEqual(was);
    expect(await seats(broken)).toHaveLength(3);
    expect(await definitions(broken)).toEqual(await definitions(before));
  });

  it("stops if a seat belongs to a non-admin who no longer has the captain role", async () => {
    await broken.query(`update public.profiles set role = 'alumnus' where id in ($1, $2)`, [people.member, people.captainB]);
    await expect(broken.exec(removeCaptainsUp())).rejects.toThrow(/captain/i);
    expect(await seats(broken)).toHaveLength(3);
  });
});

describe("the rollback", () => {
  it("brings back the table, its rule, its grants and row security, and every seat exactly", async () => {
    expect(await seats(undone)).toEqual(await seats(before));
    expect(await rules(undone)).toEqual(await rules(before));
    // Members get back exactly what the schema granted them: reading the four columns. With Supabase's default grants the
    // table had more for them before (table-wide rights it never needed); the rollback does not hand those back.
    const restored = await grants(undone);
    expect(restored.map((row) => `${row.privilege_type} ${row.column_name}`)).toEqual(
      ["appointed_by", "created_at", "passout_year", "profile_id"].map((column) => `SELECT ${column}`),
    );
    expect(await grants(before)).toEqual(expect.arrayContaining(restored));
    expect(await security(undone)).toEqual(await security(before));
    expect((await undone.query(`select to_regclass('public.retired_batch_captains') as t`)).rows[0]).toEqual({ t: null });
  });

  it("gives every former captain the captain role back, and leaves the admin who held a seat an admin", async () => {
    expect(await census(undone)).toEqual(await census(before));
  });

  it("restores every function exactly, with its grants, and the setting row as it was", async () => {
    expect(await definitions(undone)).toEqual(await definitions(before));
    expect(await flags(undone)).toEqual(await flags(before));
    expect((await undone.query(`select count(*)::int as n from pg_constraint where conname = 'profiles_role_not_captain'`)).rows[0]).toEqual({ n: 0 });
  });

  it("gives a captain back the sight of held photographs in their batch", async () => {
    expect(await idsOf(undone, people.captainA, `select id from public.held_photos()`)).toContain(shots.heldInA);
  });

  it("can be followed by the migration again, which then works as the first time did", async () => {
    await undone.exec(removeCaptainsUp());
    expect(await idsOf(undone, people.captainA, `select id from public.held_photos()`)).toEqual([]);
    expect((await census(undone)).profiles).toEqual((await census(twice)).profiles);
  });
});
