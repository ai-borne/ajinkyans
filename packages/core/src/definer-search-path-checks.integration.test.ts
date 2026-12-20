import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hardeningName, openChainDb, readSupabase } from "./definer-chain-fixture";
import { safePathPredicate } from "./definer-guard";

// The read-only queries handed over with the migration, run before and after it. They are the ones to run on
// Supabase, so they are tested like code: they must only read, and they must say the right thing in both states.
const up = readSupabase(`migrations/${hardeningName}.sql`);
const pre = readSupabase(`checks/${hardeningName}.pre.sql`);
const post = readSupabase(`checks/${hardeningName}.post.sql`);

type Row = { n: number; check: string; ok: boolean | null; detail: string };
const answers = (rows: Row[]) => rows.filter((row) => row.ok !== null).map((row) => row.ok);
const detail = (rows: Row[], n: number) => rows.find((row) => row.n === n)?.detail;

let db: PGlite;

// Runs a check inside a READ ONLY transaction, so any write in it would be refused.
async function run(sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}

beforeAll(async () => {
  db = await openChainDb({ before: hardeningName });
}, 120_000);
afterAll(async () => {
  await db.close();
});

describe("the read-only checks for the hardening migration", () => {
  it("carry the same rule as the CI guard, word for word", () => {
    expect(pre).toContain(safePathPredicate);
    expect(post).toContain(safePathPredicate);
  });

  it("say, before the migration, that it is ready to apply, and report the facts to read", async () => {
    const before = await run(pre);
    expect(answers(before)).toEqual([true, true, true]);
    expect(detail(before, 4)).toMatch(/^[0-9a-f]{32}$/);
    // Supabase grants every new function to the service role by default (see supabase-defaults.ts), as it is live.
    expect(detail(before, 5)).toContain("is_admin -us");
    expect(detail(before, 5)).toContain("glance_photos --s");
    expect(detail(before, 6)).toContain("authenticated");
    expect(detail(before, 6)).toContain("granted to public: true");
    expect(detail(before, 7)).toMatch(/^authenticated=(true|false) anon=(true|false)$/);
    expect(detail(before, 9)).toBe("not present");
  });

  it("say, before the migration, that the post-check would fail, so it is not a rubber stamp", async () => {
    expect(answers(await run(post))).toEqual([true, false, true, false]);
  });

  it("report rls_auto_enable, which is not ours, without counting it against the migration", async () => {
    await db.exec(`create function public.rls_auto_enable() returns event_trigger language plpgsql security definer set search_path = pg_catalog as $$ begin null; end $$`);
    try {
      const rows = await run(pre);
      expect(detail(rows, 9)).toContain("public.rls_auto_enable");
      expect(detail(rows, 9)).toContain("definer=true setting=search_path=pg_catalog");
      expect(detail(rows, 8)).toContain("rls_auto_enable");
    } finally {
      await db.exec("drop function public.rls_auto_enable()");
    }
  });

  it("say, after the migration, that everything is in place, with the same fingerprint and grants as before", async () => {
    const before = await run(pre);
    await db.exec(up);
    const after = await run(post);
    expect(answers(after)).toEqual([true, true, true, true]);
    expect(detail(after, 4)).toBe(detail(before, 4));
    expect(detail(after, 5)).toBe(detail(before, 5));
    expect(detail(after, 9)).toBe("none");
  });

  it("say, after the migration, that the pre-check is no longer ready to apply, so running it twice cannot mislead", async () => {
    expect(answers(await run(pre))).toEqual([true, false, true]);
  });

  it("notice a function that is still open, naming it", async () => {
    await db.exec(`create function public.left_open() returns int language sql security definer set search_path = public as $$ select 1 $$`);
    try {
      const rows = await run(post);
      expect(answers(rows)).toEqual([true, true, true, false]);
      expect(detail(rows, 6)).toBe("left_open");
    } finally {
      await db.exec("drop function public.left_open()");
    }
  });
});
