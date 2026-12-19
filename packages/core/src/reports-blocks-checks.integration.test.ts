import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { block, openReportsWorld, people, reportsBlocksUp, reportsPost, reportsPre } from "./reports-blocks-fixture";

// The read-only queries Sunil runs in the SQL editor before and after the reports and blocks migration. They are tested
// like code: they only read, every "ok" row is true in the state it is written for and false where it should warn, and
// the KEEP rows agree.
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
  [before, after, odd] = await Promise.all([1, 2, 3].map(() => openReportsWorld({ migrated: false })));
  await after.exec(reportsBlocksUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, odd].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today (Phase 6 applied)", async () => {
    const rows = await run(before, reportsPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(6);
    expect(failing(rows)).toEqual([]);
    expect(reportsPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("keeps the photograph and notice counts", async () => {
    expect(keep(await run(before, reportsPre())).join("\n")).toMatch(
      /photos=6 not_removed=5 held=1[\s\S]*notifications=2 photo_like=1 photo_tag=1/,
    );
  });

  it("warns once the migration is applied: the read rule, the notice rule and search_photos have changed, the new parts exist", async () => {
    expect(failing(await run(after, reportsPre()))).toEqual([2, 3, 4, 5, 6]);
  });

  it("warns when the likes migration of Phase 6 is not the one written", async () => {
    await odd.exec(`drop function public.photo_like_summary(uuid[])`);
    expect(failing(await run(odd, reportsPre()))).toEqual([1]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await run(after, reportsPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(9);
    expect(failing(rows)).toEqual([]);
    expect(reportsPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before the migration, because nothing it checks is there", async () => {
    expect(failing(await run(before, reportsPost()))).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7, 8]));
  });

  it("says not ok once a block has been written, because the new tables must start empty", async () => {
    const used = await openReportsWorld({ migrated: true });
    try {
      await block(used, people.one, people.pest);
      expect(failing(await run(used, reportsPost()))).toEqual([9]);
    } finally {
      await used.close();
    }
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, reportsPost()))).toEqual(keep(await run(before, reportsPre())));
  });
});
