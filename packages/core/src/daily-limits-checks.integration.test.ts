import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { claim, close, limits, openLimitWorld, people, tagged } from "./daily-limits-fixture";
import { failingAfter, rowsAfter } from "./phase-19b-fixture";
import { codeOf, runAs, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { noTags, NUMBERS, PHOTO, remove, rowsOf } from "./remove-tags-fixture";

// The two changes themselves, their undo, and the checks that are run in the SQL editor before and after each.
let before: PGlite;
let between: PGlite;
let closed: PGlite;
let undoneOne: PGlite;
let undoneTwo: PGlite;
beforeAll(async () => {
  [before, between, closed, undoneOne, undoneTwo] = await Promise.all((["before", "migrated", "closed", "migrated", "closed"] as const).map(openLimitWorld)) as [PGlite, PGlite, PGlite, PGlite, PGlite];
  await between.exec(limits.up);
  await closed.exec(close.up);
  for (const sql of [limits.down, limits.down]) await undoneOne.exec(sql);
  for (const sql of [close.down, close.down]) await undoneTwo.exec(sql);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, between, closed, undoneOne, undoneTwo].map((db) => db?.close()));
});

describe("the checks", () => {
  it("only read, say ok, and carry the same KEEP rows, also when a change was run twice", async () => {
    for (const sql of [limits.pre, limits.post, close.pre, close.post]) onlyReads(sql);
    for (const [first, last, counts] of [
      [await runChecks(before, limits.pre), await runChecks(between, limits.post), [3, 6]],
      [await runChecks(between, close.pre), await runChecks(closed, close.post), [2, 3]],
    ] as const) {
      expect([failing(first), failing(last)]).toEqual([[], []]);
      expect([oks(first).length, oks(last).length]).toEqual(counts);
      expect(keep(first)).toHaveLength(2);
      expect(keep(last)).toEqual(keep(first));
    }
  });

  it("say so when a change is applied already, or not yet", async () => {
    expect(failing(await runChecks(between, limits.pre))).toEqual([1, 2]);
    expect(failing(await runChecks(before, limits.post))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(failing(await runChecks(before, close.pre))).toEqual([2]);
    expect(failing(await runChecks(closed, close.pre))).toEqual([1]);
    expect(failing(await runChecks(between, close.post))).toEqual([1, 2]);
  });

  it("the pre-check counts the names that are alike, and those with a kept word, and lets both stay", async () => {
    const counts = (rows: Awaited<ReturnType<typeof runChecks>>) => rows.filter(({ check }) => check.startsWith("COUNT")).map(({ detail }) => detail);
    expect(counts(await runChecks(before, limits.pre))).toEqual(["0 of 7", "0"]);
    const rows = await rowsAfter(before, limits.pre, `update public.profiles set username = 'Asha Patil' where id = '${people.ravi}'; update public.profiles set username = 'asha-patil' where id = '${people.mira}'; update public.profiles set username = 'Support Team' where id = '${people.leaver}';`);
    expect(counts(rows)).toEqual(["2 of 7", "1"]);
    expect(failing(rows)).toEqual([]);
  });

  it.each([
    ["alter function public.claim_tag_emails(uuid) security invoker", [1]],
    ["alter function public.count_today(uuid, text) security definer", [1]],
    ["grant execute on function public.claim_tag_emails(uuid) to authenticated", [2]],
    ["grant execute on function public.count_today(uuid, text) to service_role", [2]],
    ["grant execute on function public.choose_notifications(boolean) to anon", [2]],
    ["grant select on public.daily_counts to authenticated", [3]],
    ["alter table public.notification_choices disable row level security", [3]],
    ["alter table public.notification_choices drop constraint notification_choices_member_id_fkey", [4]],
    ["alter table public.profiles disable trigger profiles_own_name", [5]],
    ["drop index public.profiles_name_key_idx", [5]],
    ["alter function public.utc_day_start() reset search_path", [6]],
  ])("the first post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(between, limits.post, change)).toEqual(rows);
  });

  it.each([
    [close.down, [1, 2]],
    ["grant execute on function public.forget_tag_notice() to authenticated", [2]],
    ["drop function public.claim_tag_emails(uuid)", [3]],
  ])("the second post-check notices what is not as it should be", async (change, rows) => {
    expect(await failingAfter(closed, close.post, change)).toEqual(rows);
  });
});

describe("the undo", () => {
  it("puts every function and right back as it was, also when it is run twice", async () => {
    expect(await catalogue(undoneOne)).toEqual(await catalogue(before));
    expect(await catalogue(undoneTwo)).toEqual(await catalogue(between));
    expect(failing(await runChecks(undoneOne, limits.pre))).toEqual([]);
    expect(failing(await runChecks(undoneTwo, close.pre))).toEqual([]);
  });

  it("can be followed by the change again", async () => {
    await story(between, async () => {
      for (const sql of [limits.down, limits.up, close.up, close.down, close.up]) await between.exec(sql);
      expect(failing((await between.query(close.post)).rows as never)).toEqual([]);
    });
  });
});

describe("between the change and the new app", () => {
  it("the app that is live goes on sending as before, and only the last step takes its way from it", async () => {
    const old = [`select * from public.tag_email_candidates('${PHOTO}', '${people.ravi}')`, `select public.tag_emails_sent_today('${people.ravi}')`, `select public.complete_tag_email(gen_random_uuid(), '${people.ravi}', 'sent')`];
    for (const sql of old) {
      expect(await codeOf(runAs(between, "server", sql))).toBe("ran");
      expect(await codeOf(runAs(closed, "server", sql))).toBe("42883");
    }
    const waiting = noTags + tagged(people.ravi, [NUMBERS.mira]);
    expect(await runAs(between, "server", old[0]!, waiting)).toHaveLength(1);
  });

  it("a removed tag takes its notice with it, before and after the last step", async () => {
    for (const db of [between, closed]) {
      await story(db, async () => {
        await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira]));
        const [tag] = await rowsOf(db, "select id from public.photo_tags");
        await remove(db, "member", String(tag!.id));
        expect(await rowsOf(db, "select id from public.notifications where kind = 'photo_tag'")).toEqual([]);
        expect(await claim(db)).toEqual([]);
      });
    }
  });
});
