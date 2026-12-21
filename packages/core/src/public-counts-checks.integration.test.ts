import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  countsDown,
  countsPost,
  countsPre,
  countsUp,
  everyFunctionSql,
  everyTableRightSql,
  exists,
  openCountsWorld,
} from "./public-counts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// The read-only queries Sunil runs in the SQL editor before and after applying Phase 12, tested like code, and the
// rollback that undoes it.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

const catalogue = async (db: PGlite) => ({
  functions: (await db.query(everyFunctionSql)).rows[0],
  rights: (await db.query(everyTableRightSql)).rows[0],
});

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openCountsWorld({ migrated: false })));
  await after.exec(countsUp());
  await undone.exec(countsUp());
  await undone.exec(countsDown());
  await undone.exec(countsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await runChecks(before, countsPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(2);
    expect(failing(rows)).toEqual([]);
    onlyReads(countsPre());
  });

  it("warns once the migration is applied: public_counts is already there", async () => {
    expect(failing(await runChecks(after, countsPre()))).toEqual([1]);
  });

  it("keeps the number of profiles and a fingerprint of every table right", async () => {
    const kept = keep(await runChecks(before, countsPre())).join("\n");
    expect(kept).toMatch(/profiles=7\b/);
    expect(kept).toMatch(/table rights=[0-9a-f]{32}/);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await runChecks(after, countsPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(5);
    expect(failing(rows)).toEqual([]);
    onlyReads(countsPost());
  });

  it("says not ok, without stopping, before the migration", async () => {
    const rows = await runChecks(before, countsPost());
    expect(failing(rows)).toEqual(oks(rows).map((row) => row.n));
  });

  it("carries the same KEEP rows as the pre-check: no profile and no table right changed", async () => {
    expect(keep(await runChecks(after, countsPost()))).toEqual(keep(await runChecks(before, countsPre())));
  });

  it("says not ok if anyone else may call it, or the server's key may", async () => {
    for (const grant of [`grant execute on function public.public_counts() to public`, `grant execute on function public.public_counts() to service_role`]) {
      await after.exec("begin");
      try {
        await after.exec(grant);
        expect(failing(await runChecks(after, countsPost()))).not.toEqual([]);
      } finally {
        await after.exec("rollback");
      }
    }
  });

  it("says not ok if the function's body changes, for example to add to the figures", async () => {
    await after.exec("begin");
    try {
      await after.exec(`create or replace function public.public_counts() returns table (alumni integer, batches integer)
        language sql stable security definer set search_path = '' as $$ select 100, 10 $$`);
      expect(failing(await runChecks(after, countsPost()))).not.toEqual([]);
    } finally {
      await after.exec("rollback");
    }
  });
});

describe("the rollback", () => {
  it("drops public_counts and leaves every other function and right as it was, even run twice", async () => {
    expect(await exists(undone)).toBe(false);
    expect(await catalogue(undone)).toEqual(await catalogue(before));
  });

  it("leaves the database ready for the pre-check again", async () => {
    expect(failing(await runChecks(undone, countsPre()))).toEqual([]);
  });
});
