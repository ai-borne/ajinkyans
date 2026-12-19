import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TAG_EMAIL_STATUS } from "./constants";
import {
  block,
  blockTagEmailDown,
  blockTagEmailFunctions,
  blockTagEmailPost,
  blockTagEmailPre,
  blockTagEmailUp,
  emailsFor,
  numbers,
  openBlockTagWorld,
  people,
  shots,
  tag,
  tagNotices,
} from "./block-tag-email-fixture";

// The read-only queries Sunil runs before and after the fix, tested like code, and the rollback that undoes it.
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

const definition = async (db: PGlite) =>
  (await db.query(
    `select proname, md5(prosrc) as body, proacl::text as acl, array_to_string(proconfig, ',') as config, prosecdef
     from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by proname`,
    [[...blockTagEmailFunctions]],
  )).rows;

let before: PGlite;
let after: PGlite;
let undone: PGlite;
let odd: PGlite;

beforeAll(async () => {
  [before, after, undone, odd] = await Promise.all([1, 2, 3, 4].map(() => openBlockTagWorld({ migrated: false })));
  await Promise.all([after, undone].map((db) => db.exec(blockTagEmailUp())));
  await block(undone, people.one, people.pest);
  await tag(undone, people.pest, shots.clear, numbers.one);
  await undone.exec(blockTagEmailDown());
  await undone.exec(blockTagEmailDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone, odd].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today (Phase 8 applied)", async () => {
    const rows = await run(before, blockTagEmailPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(4);
    expect(failing(rows)).toEqual([]);
    expect(blockTagEmailPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("keeps the tag notice counts by email status", async () => {
    expect(keep(await run(before, blockTagEmailPre())).join("\n")).toMatch(/photo_tag pending=1/);
  });

  it("warns once the fix is applied: both functions have changed", async () => {
    expect(failing(await run(after, blockTagEmailPre()))).toEqual([2, 3]);
  });

  it("warns when Phase 8 is not applied", async () => {
    await odd.exec(`drop table public.member_blocks cascade`);
    expect(failing(await run(odd, blockTagEmailPre()))).toEqual(expect.arrayContaining([1]));
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the fix is applied", async () => {
    const rows = await run(after, blockTagEmailPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(4);
    expect(failing(rows)).toEqual([]);
    expect(blockTagEmailPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before the fix", async () => {
    expect(failing(await run(before, blockTagEmailPost()))).toEqual(expect.arrayContaining([1, 2]));
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, blockTagEmailPost()))).toEqual(keep(await run(before, blockTagEmailPre())));
  });
});

describe("the rollback", () => {
  it("puts back both functions exactly as the hardening migration wrote them, with the same grants, even run twice", async () => {
    expect(await definition(undone)).toEqual(await definition(before));
  });

  it("leaves a notice the fix marked as no email as it is, so undoing never sends a stale email", async () => {
    expect(await tagNotices(undone, shots.clear)).toEqual([{ user_id: people.one, email_status: TAG_EMAIL_STATUS.skipped }]);
    expect(await emailsFor(undone, people.pest, shots.clear)).toEqual([]);
  });

  it("brings back the old behaviour for new tags", async () => {
    await tag(undone, people.pest, shots.clear, numbers.two);
    await block(undone, people.two, people.pest);
    expect(await emailsFor(undone, people.pest, shots.clear)).toEqual(["gopal@example.test"]);
  });
});
