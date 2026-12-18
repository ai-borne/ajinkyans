import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openModerationDb } from "./moderation-fixture";

// The read-only queries handed over with the migration, run against the database fixture before and after it. They are
// the ones to run on Supabase, so they are tested like code: they must read only, and they must say the right thing in both states.
const folder = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const read = (path: string) => readFileSync(join(folder, path), "utf8");
const migration = read("migrations/20261218220000_remove_photo.sql");
const pre = read("checks/20261218220000_remove_photo.pre.sql");
const post = read("checks/20261218220000_remove_photo.post.sql");

type Row = { n: number; check: string; ok: boolean | null; detail: string };
let db: PGlite;

// Runs a check inside a READ ONLY transaction, so any write in it would be refused.
async function runChecks(sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}
const answers = (rows: Row[]) => rows.filter((row) => row.ok !== null).map((row) => row.ok);
const detail = (rows: Row[], n: number) => rows.find((row) => row.n === n)?.detail;

beforeAll(async () => {
  db = await openModerationDb();
});
afterAll(async () => {
  await db.close();
});

describe("the read-only checks for the removal migration", () => {
  let before: Row[];

  it("say, before the migration, that it is ready to apply, and keep the facts to compare afterwards", async () => {
    before = await runChecks(pre);
    expect(answers(before)).toEqual([true, true, true, true, true]);
    expect(detail(before, 6)).toMatch(/^total=\d+ removed=\d+$/);
    expect(detail(before, 7)).toMatch(/^[0-9a-f]{32}$/);
    expect(detail(before, 8)).toBe("authenticated=true anon=true");
    expect(detail(before, 9)).toContain("is_admin");
  });

  it("say, before the migration, that the post-check would fail, so it is not a rubber stamp", async () => {
    expect(answers(await runChecks(post))).toEqual([false, false, false, false, false, true]);
  });

  it("say, after the migration, that everything is in place, with the same photo counts and WITH CHECK fingerprint as before", async () => {
    await db.exec(migration);
    const after = await runChecks(post);
    expect(answers(after)).toEqual([true, true, true, true, true, true]);
    expect(detail(after, 7)).toBe(detail(before, 6));
    expect(detail(after, 6)).toBe(detail(before, 7));
    expect(detail(after, 8)).toContain("photos_moderate (UPDATE)");
  });

  it("say, after the migration, that the pre-check is no longer ready to apply (so running it twice cannot mislead)", async () => {
    expect(answers(await runChecks(pre)).slice(0, 3)).toEqual([false, true, false]);
  });
});
