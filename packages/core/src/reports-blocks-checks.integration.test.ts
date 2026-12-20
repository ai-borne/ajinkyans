import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { block, openReportsWorld, people, reportsBlocksUp, reportsPost, reportsPre } from "./reports-blocks-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// The read-only queries Sunil runs in the SQL editor before and after the reports and blocks migration. They are tested
// like code: they only read, every "ok" row is true in the state it is written for and false where it should warn, and
// the KEEP rows agree.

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
    const rows = await runChecks(before, reportsPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(6);
    expect(failing(rows)).toEqual([]);
    onlyReads(reportsPre());
  });

  it("keeps the photograph and notice counts", async () => {
    expect(keep(await runChecks(before, reportsPre())).join("\n")).toMatch(
      /photos=6 not_removed=5 held=1[\s\S]*notifications=2 photo_like=1 photo_tag=1/,
    );
  });

  it("warns once the migration is applied: the read rule, the notice rule and search_photos have changed, the new parts exist", async () => {
    expect(failing(await runChecks(after, reportsPre()))).toEqual([2, 3, 4, 5, 6]);
  });

  it("warns when the likes migration of Phase 6 is not the one written", async () => {
    await odd.exec(`drop function public.photo_like_summary(uuid[])`);
    expect(failing(await runChecks(odd, reportsPre()))).toEqual([1]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await runChecks(after, reportsPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(9);
    expect(failing(rows)).toEqual([]);
    onlyReads(reportsPost());
  });

  it("says not ok before the migration, because nothing it checks is there", async () => {
    expect(failing(await runChecks(before, reportsPost()))).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7, 8]));
  });

  it("says not ok once a block has been written, because the new tables must start empty", async () => {
    const used = await openReportsWorld({ migrated: true });
    try {
      await block(used, people.one, people.pest);
      expect(failing(await runChecks(used, reportsPost()))).toEqual([9]);
    } finally {
      await used.close();
    }
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await runChecks(after, reportsPost()))).toEqual(keep(await runChecks(before, reportsPre())));
  });
});
