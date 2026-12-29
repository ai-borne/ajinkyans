import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { failingAfter } from "./phase-19b-fixture";
import { story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks, type CheckRow } from "./read-only-checks";
import { down, noTags, NUMBERS, openTagWorld, people, post, pre, remove, rowsOf, tagNo, tagSql, up } from "./remove-tags-fixture";

// The change itself, its undo, and the two checks that are run in the SQL editor before and after it.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
beforeAll(async () => {
  [before, after, undone] = await Promise.all([openTagWorld({ migrated: false }), openTagWorld({ migrated: true }), openTagWorld({ migrated: true })]);
  await after.exec(up);
  for (const sql of [down, down]) await undone.exec(sql);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the checks", () => {
  it("only read, say ok, and carry the same KEEP rows, also when the change was run twice", async () => {
    for (const sql of [pre, post]) onlyReads(sql);
    const [first, last] = [await runChecks(before, pre), await runChecks(after, post)];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([3, 7]);
    expect(keep(first)).toHaveLength(2);
    expect(keep(last)).toEqual(keep(first));
  });

  it("say so when it is applied already, or not yet", async () => {
    expect(failing(await runChecks(after, pre))).toEqual([1, 2]);
    expect(failing(await runChecks(before, post))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it.each([
    ["alter function public.remove_tag(uuid, uuid) security invoker", [1]],
    ["grant execute on function public.remove_tag(uuid, uuid) to anon", [2]],
    ["grant execute on function public.tag_email_candidates(uuid, uuid) to authenticated", [2]],
    ["grant select on public.tags_taken_off to authenticated", [3]],
    ["alter table public.tag_pace disable row level security", [3]],
    ["alter table public.tags_taken_off drop constraint tags_taken_off_member_id_fkey", [4]],
    ["alter table public.photo_tags disable trigger photo_tags_stay_off", [5]],
    ["grant delete on public.photo_tags to authenticated", [7]],
    ["drop index public.notifications_tag_idx", [7]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post, change)).toEqual(rows);
  });
});

describe("the undo", () => {
  it("puts every function and right back as it was, also when it is run twice", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(failing(await runChecks(undone, pre))).toEqual([]);
    expect(keep(await runChecks(undone, pre))).toEqual(keep(await runChecks(before, pre)));
  });

  it("goes through when an admin has removed a tag, and keeps that line", async () => {
    await story(after, async () => {
      await after.exec(noTags + tagSql(tagNo(1), NUMBERS.mira, people.ravi));
      await remove(after, "admin", tagNo(1));
      for (const sql of [down, down]) await after.exec(sql);
      expect(await rowsOf(after, "select action from public.admin_actions")).toEqual([{ action: "tag_removed" }]);
      for (const sql of [up, up]) await after.exec(sql);
      expect(failing((await after.query<CheckRow>(post)).rows)).toEqual([]);
    });
  });
});
