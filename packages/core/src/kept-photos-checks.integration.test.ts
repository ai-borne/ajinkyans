import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { at, kept, notShownSql, openKeptWorld, QUESTION } from "./kept-photos-fixture";
import { failingAfter } from "./phase-19b-fixture";
import { feedPosts, photoNo, runAs, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks, type CheckRow } from "./read-only-checks";

// The change itself, its undo, and the checks that are run in the SQL editor before and after it.
let before: PGlite;
let after: PGlite;
let first: CheckRow[];
beforeAll(async () => {
  [before, after] = (await Promise.all([openKeptWorld("before"), openKeptWorld("before")])) as [PGlite, PGlite];
  first = await runChecks(after, kept.pre);
  for (const sql of [kept.up, kept.up]) await after.exec(sql);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

describe("the checks", () => {
  it("only read, say ok, and carry the same KEEP row", async () => {
    for (const sql of [kept.pre, kept.post]) onlyReads(sql);
    const last = await runChecks(after, kept.post);
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([5, 4]);
    expect(keep(first)).toHaveLength(1);
    expect(keep(last)).toEqual(keep(first));
  });

  it("say so when it is applied already, or not yet", async () => {
    expect(failing(await runChecks(after, kept.pre))).toEqual([1, 2]);
    expect(failing(await runChecks(before, kept.post))).toEqual([1, 2, 3]);
  });

  // The database's owner here may do everything, so somebody else asks: one who is let past the row rules, as on the live database.
  it.each([
    ["select, delete", []],
    ["select", [4]],
    ["delete", [4]],
  ])("the pre-check looks whether the one who applies it may end sign-ins: with %s", async (rights, rows) => {
    const as = `create role applies bypassrls; grant usage on schema auth to applies; grant ${rights} on auth.sessions to applies; set local role applies`;
    expect(await failingAfter(before, kept.pre, as)).toEqual(rows);
  });

  it.each([
    ["alter table auth.sessions drop column created_at", [4]],
    ["alter table auth.refresh_tokens drop constraint refresh_tokens_session_id_fkey", [5]],
    ["create table auth.more (session_id uuid references auth.sessions (id))", [5]],
    ["drop function public.photos_without_record(uuid[])", [3]],
  ])("the pre-check notices: %s", async (change, rows) => {
    expect(await failingAfter(before, kept.pre, change)).toEqual(rows);
  });

  it.each([
    ["alter function public.end_sign_ins(uuid, uuid, timestamptz, timestamptz) security invoker", [1]],
    ["alter function public.photos_not_shown(uuid[]) security definer", [1]],
    [kept.up.replaceAll("> 200", "> 2000"), [1]],
    ["grant execute on function public.end_sign_ins(uuid, uuid, timestamptz, timestamptz) to authenticated", [2]],
    ["grant execute on function public.photos_not_shown(uuid[]) to anon", [2]],
    ["create role other; alter function public.end_sign_ins(uuid, uuid, timestamptz, timestamptz) owner to other", [3]],
    ["alter table auth.refresh_tokens drop constraint refresh_tokens_session_id_fkey", [4]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, kept.post, change)).toEqual(rows);
  });
});

describe("the change", () => {
  it("gives each function its rights and an empty search_path: a member may only ask, as themselves, and the server alone may end sign-ins", async () => {
    const { rows } = await after.query<Record<string, unknown>>(
      `select proname, prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
       from pg_proc where pronamespace = 'public'::regnamespace and proname in ('end_sign_ins', 'may_read_members', 'photos_not_shown') order by proname`,
    );
    const each = { proconfig: ['search_path=""'], anon: false };
    expect(rows).toEqual([
      { proname: "end_sign_ins", prosecdef: true, ...each, member: false, server: true },
      { proname: "may_read_members", prosecdef: true, ...each, member: true, server: false },
      { proname: "photos_not_shown", prosecdef: false, ...each, member: true, server: false },
    ]);
  });

  it("lets the app that is live go on until the new one is there", async () => {
    const feed = async (db: PGlite) =>
      (await feedPosts(db, "member", "", at("/rpc/feed_posts"))).map(({ uploader_username, photos }) => [uploader_username, photos.map(({ id }) => id).join()]).sort();
    expect(await feed(before)).not.toEqual([]);
    expect(await feed(after)).toEqual(await feed(before));
  });

  it("can be undone, twice if need be, and made again", async () => {
    await story(after, async () => {
      for (const sql of [kept.down, kept.down]) await after.exec(sql);
      expect(await catalogue(after)).toEqual(await catalogue(before));
      expect(failing((await after.query(kept.pre)).rows as never)).toEqual([]);
      await after.exec(kept.up);
      expect(failing((await after.query(kept.post)).rows as never)).toEqual([]);
    });
    expect(await runAs(after, "member", notShownSql([photoNo(99)]), QUESTION)).toEqual([{ id: photoNo(99) }]);
  });
});
