import type { PGlite } from "@electric-sql/pglite";
import { expect } from "vitest";

// Test support, shared by every test of the read-only checks in supabase/checks/ that Sunil runs in the SQL editor
// before and after applying a migration. Each check prints numbered rows: a true/false "ok" (null for a KEEP row, which
// is only printed so the pre-check and post-check can be compared) and a detail.
export type CheckRow = { n: number; check: string; ok: boolean | null; detail: string };

export const oks = (rows: CheckRow[]) => rows.filter((row) => row.ok !== null);
export const failing = (rows: CheckRow[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
export const keep = (rows: CheckRow[]) =>
  rows.filter((row) => row.check.startsWith("KEEP")).map((row) => `${row.check}: ${row.detail}`);

// Any statement that could change something. A check file must contain none of them outside its comments, but it may ask whether
// somebody has the right to one.
export const writes = /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|comment|set)\b/i;
export const onlyReads = (sql: string) => expect(sql.replace(/--.*$/gm, "").replace(/has_table_privilege\([^()]*\)/g, "")).not.toMatch(writes);

/** Runs one check file in a read-only transaction that is always rolled back, so a check can never change anything. */
export async function runChecks(db: PGlite, sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<CheckRow>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}
