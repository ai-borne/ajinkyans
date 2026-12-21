import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { expectedRights } from "./base-table-rights";
import { openTidyWorld, tidyDown, tidyPost, tidyPre, tidyUp } from "./privilege-tidy-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// The read-only checks Sunil runs in the SQL editor around applying the tidy-up. The pre-check says ok on the database as
// it is live and shows today's rights; the post-check says ok once it is applied; both print the same KEEP rows.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openTidyWorld({ migrated: false })));
  await after.exec(tidyUp());
  await undone.exec(tidyUp());
  await undone.exec(tidyDown());
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

const numbered = (rows: { n: number; check: string }[], start: string) =>
  rows.filter((row) => row.check.startsWith(start)).map((row) => row.n);

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await runChecks(before, tidyPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(6);
    expect(failing(rows)).toEqual([]);
    onlyReads(tidyPre());
  });

  it("confirms retired_batch_captains is gone and that removal never leans on photos_moderate", async () => {
    const checks = (await runChecks(before, tidyPre())).map((row) => row.check).join("\n");
    expect(checks).toMatch(/retired_batch_captains is gone/);
    expect(checks).toMatch(/remove_photo runs as an owner that row security does not hold back/);
    expect(checks).toMatch(/members cannot change deleted_at or deleted_by/);
  });

  it("warns once the migration is applied, on exactly the two rows that show what it takes away", async () => {
    const rows = await runChecks(after, tidyPre());
    expect(failing(rows)).toEqual(numbered(rows, "TO TAKE AWAY"));
    expect(numbered(rows, "TO TAKE AWAY")).toHaveLength(2);
  });

  it("is ready again after the rollback", async () => {
    expect(failing(await runChecks(undone, tidyPre()))).toEqual([]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await runChecks(after, tidyPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(6);
    expect(failing(rows)).toEqual([]);
    onlyReads(tidyPost());
  });

  it("wants the very rights the audit lists", () => {
    expect(tidyPost()).toContain(`'${expectedRights("glance_guesses")}'`);
    expect(tidyPost()).toContain(`'${expectedRights("app_flags")}'`);
  });

  it("says not ok before the migration on the server's rights and the rule, and nowhere else", async () => {
    const rows = await runChecks(before, tidyPost());
    expect(failing(rows)).toEqual(numbered(rows, "CHANGED"));
    expect(numbered(rows, "CHANGED")).toHaveLength(3);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    const pre = keep(await runChecks(before, tidyPre()));
    expect(keep(await runChecks(after, tidyPost()))).toEqual(pre);
    expect(pre.join("\n")).toMatch(/vouching=(true|false)/);
    expect(pre.join("\n")).toMatch(/guesses=1/);
    expect(pre.length).toBeGreaterThanOrEqual(4);
  });
});
