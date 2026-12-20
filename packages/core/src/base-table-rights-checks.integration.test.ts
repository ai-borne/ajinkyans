import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE_TABLES } from "./base-table-rights";
import { baseRightsDown, baseRightsPost, baseRightsPre, baseRightsUp, openBaseRightsWorld } from "./base-table-rights-fixture";

// The read-only checks Sunil runs in the SQL editor around applying the migration. The pre-check says ok on the database
// as it is live; the post-check says ok once the migration is applied, shows each role's rights per table, and prints
// the same KEEP rows (photographs, not removed, cleared, and the untouched temporary-table and rls_auto_enable rights).
type Row = { n: number; check: string; ok: boolean | null; detail: string };
const oks = (rows: Row[]) => rows.filter((row) => row.ok !== null);
const failing = (rows: Row[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
const keep = (rows: Row[]) => rows.filter((row) => row.check.startsWith("KEEP")).map((row) => `${row.check}: ${row.detail}`);
const writes = /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|comment|set)\b/i;
const onlyReads = (sql: string) => expect(sql.replace(/--.*$/gm, "")).not.toMatch(writes);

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
let undone: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openBaseRightsWorld({ migrated: false })));
  await after.exec(baseRightsUp());
  await undone.exec(baseRightsUp());
  await undone.exec(baseRightsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await run(before, baseRightsPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(4);
    expect(failing(rows)).toEqual([]);
    onlyReads(baseRightsPre());
  });

  it("warns once the migration is applied: there is nothing left to take away", async () => {
    expect(failing(await run(after, baseRightsPre()))).toEqual([3]);
  });

  it("is ready again after the rollback", async () => {
    expect(failing(await run(undone, baseRightsPre()))).toEqual([]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await run(after, baseRightsPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(BASE_TABLES.length + 2);
    expect(failing(rows)).toEqual([]);
    onlyReads(baseRightsPost());
  });

  it("shows each table's rights, so they can be read per role", async () => {
    const rows = await run(after, baseRightsPost());
    for (const table of BASE_TABLES) expect(rows.some((row) => row.check.startsWith(`${table}:`))).toBe(true);
  });

  it("says not ok on every table and the sequence before the migration, and only there", async () => {
    const rows = await run(before, baseRightsPost());
    const perTable = rows.filter((row) => /^(profiles|vouches|photos|photo_tags|notifications|glance_guesses_id_seq):/.test(row.check));
    expect(failing(rows)).toEqual(perTable.map((row) => row.n));
    expect(perTable).toHaveLength(BASE_TABLES.length + 1);
  });

  it("carries the same KEEP rows as the pre-check: photographs, not removed, cleared, and what is left untouched", async () => {
    const pre = keep(await run(before, baseRightsPre()));
    expect(keep(await run(after, baseRightsPost()))).toEqual(pre);
    expect(pre.join("\n")).toMatch(/photographs=8 not removed=7 clear=6/);
    expect(pre.join("\n")).toMatch(/temporary tables/);
  });
});
