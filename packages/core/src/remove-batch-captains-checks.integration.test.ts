import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readSupabase } from "./definer-chain-fixture";
import { openCaptainWorld, people, removeCaptainsName, removeCaptainsUp } from "./former-captain-fixture";

// The read-only queries Sunil runs in the SQL editor before and after the removal. They are tested like code: they only
// read, every "ok" row is true in the state it is written for and false where it should warn, and the KEEP rows agree.
const pre = readSupabase(`checks/${removeCaptainsName}.pre.sql`);
const post = readSupabase(`checks/${removeCaptainsName}.post.sql`);

type Row = { n: number; check: string; ok: boolean | null; detail: string };
const oks = (rows: Row[]) => rows.filter((row) => row.ok !== null);
const failing = (rows: Row[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
const detail = (rows: Row[], n: number) => rows.find((row) => row.n === n)?.detail;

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
  [before, after, odd] = await Promise.all([1, 2, 3].map(() => openCaptainWorld({ migrated: false })));
  await after.exec(removeCaptainsUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, odd].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today", async () => {
    const rows = await run(before, pre);
    expect(oks(rows).length).toBeGreaterThanOrEqual(4);
    expect(failing(rows)).toEqual([]);
    expect(pre.replace(/--.*$/gm, "")).not.toMatch(/\b(insert|update|delete|alter|drop|create|grant|revoke|truncate)\b/i);
  });

  it("lists each captain, what they could see, the setting and the counts to keep", async () => {
    const rows = await run(before, pre);
    const keep = rows.filter((row) => row.check.startsWith("KEEP")).map((row) => row.detail).join("\n");
    expect(keep).toContain(`1998 ${people.captainA}`);
    expect(keep).toContain(`2004 ${people.captainB}`);
    expect(keep).toMatch(/captain_review enabled=false/);
    expect(keep).toMatch(/alumnus=4 captain=2 admin=1/);
    expect(keep).toMatch(/photos=6 tags=1 notices=1/);
  });

  it("warns when a captain has no seat, or a seat has no captain", async () => {
    await odd.exec(`select set_config('ajinkyans.privileged', '1', false)`);
    await odd.query(`update public.profiles set role = 'captain' where id = $1`, [people.member]);
    expect(failing(await run(odd, pre))).toEqual([1]);
    await odd.query(`update public.profiles set role = 'alumnus' where id in ($1, $2)`, [people.member, people.captainB]);
    expect(failing(await run(odd, pre))).toEqual([1]);
  });

  it("warns when a function to be replaced is not the one this migration was written against", async () => {
    await odd.exec(`create or replace function public.captain_review_enabled() returns boolean language sql stable security definer
      set search_path = '' as $$ select true $$`);
    expect(failing(await run(odd, pre))).toEqual([1, 2]);
  });

  it("refuses to run at all once the migration is applied, because the table it reads is gone", async () => {
    await expect(run(after, pre)).rejects.toThrow(/batch_captains/);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await run(after, post);
    expect(oks(rows).length).toBeGreaterThanOrEqual(6);
    expect(failing(rows)).toEqual([]);
    expect(post.replace(/--.*$/gm, "")).not.toMatch(/\b(insert|update|delete|alter|drop|create|grant|revoke|truncate)\b/i);
  });

  it("refuses to run at all before the migration, because the table it reads is not there yet", async () => {
    await expect(run(before, post)).rejects.toThrow(/retired_batch_captains/);
  });

  it("carries KEEP rows that match the pre-check's: the same seats and the same counts, the captains now alumni", async () => {
    const [was, now] = [await run(before, pre), await run(after, post)];
    const keep = (rows: Row[], word: string) => rows.find((row) => row.check.startsWith(`KEEP: ${word}`))?.detail;
    expect(keep(now, "seats")).toEqual(keep(was, "seats"));
    expect(keep(now, "rows")).toEqual(keep(was, "rows"));
    expect(keep(now, "roles")).toMatch(/alumnus=6 captain=0 admin=1/);
    expect(detail(now, 1)).toBe("none");
  });
});
