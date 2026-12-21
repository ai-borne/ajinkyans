import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue, rowCounts } from "./account-deletion-fixture";
import { oneCallDown, oneCallPost, oneCallPre, oneCallUp, openOneCallWorld } from "./one-call-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// Speed fix 2: the migration's footprint, the read-only queries Sunil runs in the SQL editor before and after applying
// it, and the rollback, tested like code, on a database with Supabase's real default grants.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
let indexesBefore: string[] = [];

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openOneCallWorld({ migrated: false })));
  await after.exec(oneCallUp());
  await after.exec(oneCallUp());
  await undone.exec(oneCallUp());
  await undone.exec(oneCallDown());
  await undone.exec(oneCallDown());
  indexesBefore = await indexes(before);
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

type Fn = { fn: string };
const functionsOf = async (db: PGlite) => ((await catalogue(db)) as { functions: Fn[] }).functions;
const rightsOf = async (db: PGlite) => ((await catalogue(db)) as { rights: unknown }).rights;
const TOUCHED = ["feed_photos", "held_photos", "viewer_context", "notices_page", "blocked_members"];
const nameOf = (fn: Fn) => fn.fn.slice(0, fn.fn.indexOf("("));
const indexes = async (db: PGlite) =>
  (await db.query<{ name: string }>(`select indexname as name from pg_indexes where schemaname = 'public' order by 1`)).rows.map((row) => row.name);

describe("the migration", () => {
  it("changes five functions and nothing else: no row, no table right, no other function, even run twice", async () => {
    expect(await rowCounts(after)).toEqual(await rowCounts(before));
    expect(await rightsOf(after)).toEqual(await rightsOf(before));
    const old = new Set((await functionsOf(before)).map((fn) => JSON.stringify(fn)));
    const changed = (await functionsOf(after)).filter((fn) => !old.has(JSON.stringify(fn)));
    expect(changed.map(nameOf).sort()).toEqual([...TOUCHED].sort());
    expect((await functionsOf(after)).length).toBe((await functionsOf(before)).length + 3);
  });

  it("adds the two indexes the new filters and the bell's number use", async () => {
    const added = (await indexes(after)).filter((name) => !indexesBefore.includes(name));
    expect(added).toEqual(["notifications_unread_idx", "photos_uploader_feed_idx"]);
  });

  it("leaves none of the five as a definer function, and none callable by a visitor or the server", async () => {
    const rows = (
      await after.query<{ name: string; definer: boolean; anon: boolean; service: boolean; member: boolean }>(
        `select p.proname as name, p.prosecdef as definer,
                has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('service_role', p.oid, 'execute') as service,
                has_function_privilege('authenticated', p.oid, 'execute') as member
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1) order by 1`,
        [TOUCHED],
      )
    ).rows;
    expect(rows).toHaveLength(5);
    for (const row of rows) expect(row).toMatchObject({ definer: false, anon: false, service: false, member: true });
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await runChecks(before, oneCallPre());
    expect(oks(rows).length).toBe(5);
    expect(failing(rows)).toEqual([]);
    onlyReads(oneCallPre());
  });

  it("warns once the migration is applied: the old shapes are gone", async () => {
    expect(failing(await runChecks(after, oneCallPre()))).toEqual([1, 2, 3, 4]);
  });

  it("keeps the row counts, a fingerprint of every table right and of every other function", async () => {
    const kept = keep(await runChecks(before, oneCallPre())).join("\n");
    expect(kept).toMatch(/photos=\d+\b/);
    expect(kept).toMatch(/table rights=[0-9a-f]{32}/);
    expect(kept).toMatch(/other functions=[0-9a-f]{32}/);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await runChecks(after, oneCallPost());
    expect(oks(rows).length).toBe(7);
    expect(failing(rows)).toEqual([]);
    onlyReads(oneCallPost());
  });

  it("says not ok, without stopping, before the migration", async () => {
    expect(failing(await runChecks(before, oneCallPost()))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await runChecks(after, oneCallPost()))).toEqual(keep(await runChecks(before, oneCallPre())));
  });

  it("says not ok if a visitor or the server's key may call one, or one of the bodies changes", async () => {
    const changes: [string, number][] = [
      [`grant execute on function public.viewer_context(text[]) to anon`, 3],
      [`grant execute on function public.notices_page(text[], integer) to service_role`, 4],
      [`grant execute on function public.blocked_members(timestamptz, uuid, integer) to anon`, 5],
      [`grant execute on function public.held_photos() to service_role`, 2],
      [`alter function public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid) security definer`, 1],
      [`create or replace function public.viewer_context(p_kinds text[] default '{}') returns table (profile jsonb, vouching boolean, unread integer)
         language sql stable security invoker set search_path = '' as $$ select null::jsonb, true, 0 $$`, 3],
    ];
    for (const [change, row] of changes) {
      await after.exec("begin");
      try {
        await after.exec(change);
        expect({ change, failing: failing(await runChecks(after, oneCallPost())) }).toEqual({ change, failing: [row] });
      } finally {
        await after.exec("rollback");
      }
    }
  });
});

describe("the rollback", () => {
  it("puts back both old functions with their old bodies and rights and drops the new ones, even run twice", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(await rowCounts(undone)).toEqual(await rowCounts(before));
    expect(await indexes(undone)).toEqual(indexesBefore);
  });

  it("leaves the database ready for the pre-check again", async () => {
    expect(failing(await runChecks(undone, oneCallPre()))).toEqual([]);
  });
});
