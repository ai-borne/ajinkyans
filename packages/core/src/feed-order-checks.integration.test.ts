import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { feedOrderUp, feedPost, feedPre, openFeedWorld } from "./feed-order-fixture";

// The read-only queries Sunil runs in the SQL editor before and after the Feed migration. They are tested like code:
// they only read, every "ok" row is true in the state it is written for and false where it should warn, and KEEP agrees.
type Row = { n: number; check: string; ok: boolean | null; detail: string };
const oks = (rows: Row[]) => rows.filter((row) => row.ok !== null);
const failing = (rows: Row[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
const keep = (rows: Row[]) => rows.filter((row) => row.check.startsWith("KEEP")).map((row) => `${row.check}: ${row.detail}`);
const writes = /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|comment|set)\b/i;

async function run(db: PGlite, sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}

let before: PGlite;
let after: PGlite;
let odd: PGlite;

beforeAll(async () => {
  [before, after, odd] = await Promise.all([1, 2, 3].map(() => openFeedWorld({ migrated: false })));
  await after.exec(feedOrderUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, odd].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today (Phase 4 applied)", async () => {
    const rows = await run(before, feedPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(4);
    expect(failing(rows)).toEqual([]);
    expect(feedPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("keeps the photograph counts", async () => {
    expect(keep(await run(before, feedPre())).join("\n")).toMatch(/photos=8 not_removed=7/);
  });

  it("warns once the migration is applied: the function and the index are already there", async () => {
    expect(failing(await run(after, feedPre()))).toEqual([2, 3]);
  });

  it("warns when the read rule is not the one Phase 4 wrote", async () => {
    await odd.exec(`create or replace function public.can_read_photo(p_uploader uuid, p_status public.moderation_status,
      p_deleted timestamptz) returns boolean language sql stable security invoker set search_path = '' as $$ select true $$`);
    expect(failing(await run(odd, feedPre()))).toEqual([1]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await run(after, feedPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(5);
    expect(failing(rows)).toEqual([]);
    expect(feedPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before the migration, because the function and the index are missing", async () => {
    expect(failing(await run(before, feedPost()))).toEqual(expect.arrayContaining([1, 2, 3, 4]));
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, feedPost()))).toEqual(keep(await run(before, feedPre())));
  });
});
