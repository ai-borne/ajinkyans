import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { close, limits, openLimitWorld } from "./daily-limits-fixture";
import { leaving, openLeavingWorld } from "./leaving-fixture";
import { failingAfter } from "./phase-19b-fixture";
import { codeOf, keyNo, runAs, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks, type CheckRow } from "./read-only-checks";
import { claimSql, counted } from "./upload-claims-fixture";

// The change itself, its undo, and the checks that are run in the SQL editor before and after it.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
let first: CheckRow[];
beforeAll(async () => {
  [before, after, undone] = (await Promise.all((["before", "before", "migrated"] as const).map(openLeavingWorld))) as [PGlite, PGlite, PGlite];
  first = await runChecks(after, leaving.pre);
  for (const sql of [leaving.up, leaving.up]) await after.exec(sql);
  // Two tries under one key, which the undo has to bring back to one line for each key.
  await undone.exec(`${counted("member", 3, 30)} update public.upload_claims set times = 2;`);
  for (const sql of [leaving.down, leaving.down]) await undone.exec(sql);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the checks", () => {
  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [leaving.pre, leaving.post]) onlyReads(sql);
    const last = await runChecks(after, leaving.post);
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([3, 6]);
    expect(keep(first)).toHaveLength(2);
    expect(keep(last)).toEqual(keep(first));
  });

  it("say so when it is applied already, or not yet", async () => {
    expect(failing(await runChecks(after, leaving.pre))).toEqual([1, 2]);
    expect(failing(await runChecks(before, leaving.post))).toEqual([1, 2, 3, 4, 5]);
  });

  it.each([
    ["alter function public.take_upload_claim(uuid, uuid) security invoker", [1]],
    ["grant execute on function public.is_leaving(uuid) to authenticated", [2]],
    ["revoke execute on function public.start_leaving() from authenticated", [2]],
    ["grant execute on function public.photos_without_record(uuid[]) to authenticated", [2]],
    ["grant select on public.leaving_members to authenticated", [3]],
    ["alter table public.leaving_members disable row level security", [3]],
    ["alter table public.leaving_members drop constraint leaving_members_member_id_fkey", [4]],
    ["alter table public.upload_claims drop column times", [5]],
    ["alter table public.photos disable trigger photos_claim", [6]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, leaving.post, change)).toEqual(rows);
  });
});

describe("the order of the live database", () => {
  it("is with the daily limits before it, and the last step of theirs after it", async () => {
    await story(after, async () => {
      expect(failing((await after.query(close.pre)).rows as never)).toEqual([]);
      await after.exec(close.up);
      expect(failing((await after.query(close.post)).rows as never)).toEqual([]);
      expect(failing((await after.query(leaving.post)).rows as never)).toEqual([]);
    });
    expect(failing(await runChecks(after, limits.post))).toEqual([]);
  });

  it("does not matter to a new database, which gets them by their dates", async () => {
    const db = await openLimitWorld("closed");
    await db.exec(leaving.up);
    expect(failing(await runChecks(db, leaving.post))).toEqual([]);
    await db.close();
  });

  it("lets the app that is live go on until the new one is there", async () => {
    expect(await codeOf(runAs(after, "member", claimSql(`'${keyNo(70)}'`)))).toBe("ran");
  });
});

describe("the undo", () => {
  it("puts every function and right back as it was, keeps the count, and can be followed by the change again", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(failing(await runChecks(undone, leaving.pre))).toEqual([]);
    expect((await undone.query("select count(*)::int as n from public.upload_claims")).rows).toEqual([{ n: 3 }]);
    await story(undone, async () => {
      await undone.exec(leaving.up);
      expect(failing((await undone.query(leaving.post)).rows as never)).toEqual([]);
    });
  });
});
