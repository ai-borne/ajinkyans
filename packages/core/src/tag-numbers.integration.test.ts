import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { READING_PACE } from "./constants";
import { SLOW_DOWN_CODE } from "./database-refusals";
import { readSupabase } from "./definer-chain-fixture";
import { failingAfter, openWorld } from "./phase-19b-fixture";
import { burst, callers, codeOf, people, postOf, runAs, type Caller, type SentPhoto, type SentPost } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// Phase 19c: a tag nobody can be named for yet is shown as its number, so what a member tagged does not seem to be lost. The lists
// are the same two calls as before, read at the same pace and by the same people.
const NAME = "20270103120000_tag_numbers";
const [up, down, pre, post] = [`migrations/${NAME}.sql`, `rollbacks/${NAME}.down.sql`, `checks/${NAME}.pre.sql`, `checks/${NAME}.post.sql`].map(readSupabase) as [string, string, string, string];
let before: PGlite;
let after: PGlite;
let undone: PGlite;

async function openLive() {
  const db = await openWorld("close", { migrated: true });
  for (const name of ["20270102120000_open_sessions_only", "20270102130000_leave_nothing", "20270102140000_reading_pace"]) await db.exec(readSupabase(`migrations/${name}.sql`));
  return db;
}
beforeAll(async () => {
  [before, after, undone] = await Promise.all([openLive(), openLive(), openLive()]);
  for (const sql of [up, up]) await after.exec(sql);
  for (const sql of [up, down, down]) await undone.exec(sql);
}, 240_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

// Mira is 5003 and Lata 5005 (posts-feed.integration.test.ts). Nobody is 1204 or 88.
const PHOTO = burst[0]!;
const tag = (photo: string, number: string, by: string = people.ravi) => `insert into public.photo_tags (photo_id, school_number, created_by) values ('${photo}', '${number}', '${by}');`;
// The world this one is built on has tags of its own, up to the limit on some photographs.
const none = "delete from public.photo_tags;";
const tags = none + tag(PHOTO, "1204") + tag(PHOTO, "5003") + tag(burst[4]!, "88") + tag(burst[4]!, "5005");
const at = (path: string) => `select set_config('request.path', '${path}', true);`;
const confirming = (on: boolean) => `update public.app_flags set enabled = ${on};`;
const postRow = async (db: PGlite, as: Caller, setup: string) => {
  const id = await postOf(db, PHOTO);
  return (await runAs<SentPost>(db, as, `select * from public.feed_posts(p_post_id := '${id}')`, at("/rpc/feed_posts") + setup))[0];
};
const photoRow = async (db: PGlite, as: Caller, setup: string) =>
  (await runAs<SentPhoto>(db, as, `select * from public.feed_photos(p_photo_id := '${PHOTO}')`, at("/rpc/feed_photos") + setup))[0];

describe("a tag whose number no member has", () => {
  it("was left out of both lists, and is now there as the number", async () => {
    expect((await photoRow(before, "member", tags))!.tagged_usernames).toEqual(["Mira"]);
    expect((await photoRow(after, "member", tags))!.tagged_usernames).toEqual(["1204", "Mira"]);
    const [was, is] = [await postRow(before, "member", tags), await postRow(after, "member", tags)];
    expect([was!.tagged_usernames, is!.tagged_usernames]).toEqual([["Lata", "Mira"], ["1204", "88", "Lata", "Mira"]]);
    expect(is!.photos.map((photo) => photo.tagged_usernames)).toEqual([["1204", "Mira"], [], [], [], ["88", "Lata"]]);
  });

  it("becomes the member's name once somebody has the number, and then the number is nowhere", async () => {
    const joined = `set local session_replication_role = replica; update public.profiles set school_number = '1204' where id = '${people.mira}'; set local session_replication_role = origin;`;
    const row = await postRow(after, "member", none + tag(PHOTO, "1204") + joined);
    expect(row!.tagged_usernames).toEqual(["Mira"]);
    expect(JSON.stringify(row)).not.toContain("1204");
  });

  it("changes nothing else that either list says", async () => {
    for (const as of ["member", "uploader", "admin"] as Caller[]) {
      for (const [name, sql] of [["feed_posts", "select * from public.feed_posts()"], ["feed_photos", "select * from public.feed_photos(p_limit := 48)"]] as const) {
        const numberless = "delete from public.photo_tags t where not exists (select 1 from public.profiles p where p.school_number = t.school_number);" + tag(burst[1]!, "5003");
        // The undo runs first, inside the reading that is then rolled back, so both read the very same rows.
        const read = (setup: string) => runAs<SentPost>(after, as, sql, setup + numberless + at(`/rpc/${name}`));
        const rows = await read("");
        expect(rows.flatMap((row) => row.tagged_usernames), `${name} for ${as}`).toContain("Mira");
        expect(rows).toEqual(await read(down));
      }
    }
  });
});

describe("who may read it, and how fast", () => {
  it("refuses a visitor and the server's key", async () => {
    for (const call of ["feed_posts", "feed_photos"]) {
      for (const as of ["visitor", "server"] as const) expect(await codeOf(runAs(after, as, `select * from public.${call}()`, at(`/rpc/${call}`) + tags))).toBe("42501");
    }
  });

  it("gives an unconfirmed member no photograph, name or number", async () => {
    for (const as of ["pending", "newcomer"] as const) {
      expect(await postRow(after, as, confirming(true) + tags)).toBeUndefined();
      expect(await photoRow(after, as, confirming(true) + tags)).toBeUndefined();
      expect(await runAs(after, as, "select school_number from public.photo_tags", confirming(true) + tags)).toEqual([]);
    }
  });

  it("does not open the tags themselves: outside the lists a member still reads only their own", async () => {
    const direct = "select school_number from public.photo_tags where school_number in ('1204', '88')";
    expect(await runAs(after, "member", direct, at("/photo_tags") + tags)).toEqual([]);
    expect(await runAs(after, "member", direct, at("/photo_tags") + none + tag(PHOTO, "1204", callers.member) + tag(burst[4]!, "88"))).toEqual([{ school_number: "1204" }]);
  });

  it("is stopped at the same number of pages in an hour", async () => {
    const pages = (count: number) => `insert into public.reading_pace (member_id, hour, pages) values ('${callers.member}', date_trunc('hour', now()), ${count});`;
    for (const read of [postRow, photoRow]) {
      expect((await read(after, "member", tags + pages(READING_PACE.limit - 1)))!.tagged_usernames).toContain("1204");
      expect(await codeOf(read(after, "member", tags + pages(READING_PACE.limit)))).toBe(SLOW_DOWN_CODE);
    }
  });
});

describe("the change and its checks", () => {
  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [pre, post]) onlyReads(sql);
    const [first, last] = [await runChecks(before, pre), await runChecks(after, post)];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([2, 3]);
    expect(keep(first)).toHaveLength(2);
    expect(keep(last)).toEqual(keep(first));
  });

  it("say so when it is applied already, or not yet", async () => {
    expect(failing(await runChecks(after, pre))).toEqual([1]);
    expect(failing(await runChecks(before, post))).toEqual([1]);
  });

  it.each([
    ["alter function public.feed_posts security definer", [2]],
    ["alter function public.feed_photos stable", [2]],
    ["grant execute on function public.feed_photos to anon", [3]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post, change)).toEqual(rows);
  });

  it("puts every function and right back as it was, also when it is undone twice", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(failing(await runChecks(undone, pre))).toEqual([]);
  });
});
