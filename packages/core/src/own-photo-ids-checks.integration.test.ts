import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue, rowCounts } from "./account-deletion-fixture";
import { openOwnIdsWorld, ownIdsDown, ownIdsPost, ownIdsPre, ownIdsUp, shapeSql } from "./own-photo-ids-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// Phase 15b: the migration's footprint, the read-only queries Sunil runs in the SQL editor before and after applying it,
// and the rollback, tested like code, on a database with Supabase's real default grants.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openOwnIdsWorld({ migrated: false })));
  await after.exec(ownIdsUp());
  await after.exec(ownIdsUp());
  await undone.exec(ownIdsUp());
  await undone.exec(ownIdsDown());
  await undone.exec(ownIdsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

const functionsOf = async (db: PGlite) => ((await catalogue(db)) as { functions: { fn: string }[] }).functions;
const rightsOf = async (db: PGlite) => ((await catalogue(db)) as { rights: unknown }).rights;

describe("the migration", () => {
  it("adds one function and nothing else: no row, no table right, no other function changes, even run twice", async () => {
    expect(await rowCounts(after)).toEqual(await rowCounts(before));
    expect(await rightsOf(after)).toEqual(await rightsOf(before));
    const old = new Set((await functionsOf(before)).map((fn) => JSON.stringify(fn)));
    const changed = (await functionsOf(after)).filter((fn) => !old.has(JSON.stringify(fn))).map((fn) => fn.fn);
    expect(changed).toEqual(["own_photo_ids()"]);
    expect((await functionsOf(after)).length).toBe((await functionsOf(before)).length + 1);
  });

  it("revokes Supabase's default rights on it, then lets members alone call it", async () => {
    expect((await after.query(shapeSql)).rows).toMatchObject([{ anon: false, member: true, service: false }]);
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await runChecks(before, ownIdsPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(2);
    expect(failing(rows)).toEqual([]);
    onlyReads(ownIdsPre());
  });

  it("warns once the migration is applied: own_photo_ids is already there", async () => {
    expect(failing(await runChecks(after, ownIdsPre()))).toEqual([1]);
  });

  it("keeps the row counts and a fingerprint of every table right", async () => {
    const kept = keep(await runChecks(before, ownIdsPre())).join("\n");
    expect(kept).toMatch(/photos=\d+\b/);
    expect(kept).toMatch(/table rights=[0-9a-f]{32}/);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await runChecks(after, ownIdsPost());
    expect(oks(rows).length).toBe(2);
    expect(failing(rows)).toEqual([]);
    onlyReads(ownIdsPost());
  });

  it("says not ok, without stopping, before the migration", async () => {
    expect(failing(await runChecks(before, ownIdsPost()))).toEqual([1, 2]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await runChecks(after, ownIdsPost()))).toEqual(keep(await runChecks(before, ownIdsPre())));
  });

  it("says not ok if a visitor or the server's key may call it, or its body changes", async () => {
    for (const change of [
      `grant execute on function public.own_photo_ids() to anon`,
      `grant execute on function public.own_photo_ids() to service_role`,
      `create or replace function public.own_photo_ids() returns table (id uuid) language sql stable security definer
         set search_path = '' as $$ select p.id from public.photos p order by p.id $$`,
    ]) {
      await after.exec("begin");
      try {
        await after.exec(change);
        expect({ change, failing: failing(await runChecks(after, ownIdsPost())).length > 0 }).toEqual({ change, failing: true });
      } finally {
        await after.exec("rollback");
      }
    }
  });
});

describe("the rollback", () => {
  it("drops the function and leaves every other function, right and row as it was, even run twice", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(await rowCounts(undone)).toEqual(await rowCounts(before));
  });

  it("leaves the database ready for the pre-check again", async () => {
    expect(failing(await runChecks(undone, ownIdsPre()))).toEqual([]);
  });
});
