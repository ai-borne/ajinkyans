import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PHOTO_PAGE_MAX } from "./constants";
import { asMember, feedIds, feedOrderDown, feedOrderUp, idsOf, openFeedWorld, people, seeds, taggedShot } from "./feed-order-fixture";

// Phase 5: feed_photos lists what search_photos lists, newest posted first, paged by (created_at, id).
let db: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [db, undone] = await Promise.all([openFeedWorld({ migrated: true }), openFeedWorld({ migrated: true })]);
  await undone.exec(feedOrderDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([db?.close(), undone?.close()]);
});

const newestFirst = (ids: string[]) =>
  seeds
    .filter((shot) => ids.includes(shot.id))
    .sort((a, b) => (a.posted === b.posted ? (a.id < b.id ? 1 : -1) : a.posted < b.posted ? 1 : -1))
    .map((shot) => shot.id);
const search = (who: string, args = "", params: unknown[] = []) =>
  idsOf(db, who, `select id from public.search_photos(${args})`, params);
const everyone = [people.admin, people.uploader, people.member, people.tagged];

describe("feed_photos order", () => {
  it("lists newest posted first whatever the capture date, and ties on posted time by id, highest first", async () => {
    const listed = await feedIds(db, people.member);
    expect(listed).toEqual(newestFirst(await search(people.member)));
    const posted = listed.map((shot) => seeds.find((row) => row.id === shot)?.posted ?? "");
    expect([...posted].sort().reverse()).toEqual(posted);
    const captured = listed.map((shot) => seeds.find((row) => row.id === shot)?.captureOn ?? "");
    expect([...captured].sort()).not.toEqual(captured);
  });

  it("orders two photographs posted at the same moment by id", async () => {
    const tied = await feedIds(db, people.admin);
    const same = seeds.filter((shot) => shot.posted === "2024-06-01T00:00:00Z").map((shot) => shot.id).sort().reverse();
    expect(tied.filter((shot) => same.includes(shot))).toEqual(same);
  });

  it("returns every visible photograph exactly once when every page is walked with the cursor", async () => {
    for (const who of everyone) {
      const walked: string[] = [];
      let cursor: { created_at: string; id: string } | null = null;
      for (let guard = 0; guard < 20; guard += 1) {
        const page: { id: string; created_at: string }[] = (
          await asMember<{ id: string; created_at: string }>(
            db,
            who,
            `select id, created_at::text from public.feed_photos(p_cursor_created_at := $1::timestamptz, p_cursor_id := $2::uuid, p_limit := 2)`,
            [cursor?.created_at ?? null, cursor?.id ?? null],
          )
        ).rows;
        if (page.length === 0) break;
        walked.push(...page.map((row) => row.id));
        const last = page[page.length - 1];
        cursor = last ? { created_at: last.created_at, id: last.id } : null;
      }
      expect(walked).toEqual(newestFirst(await search(who)));
      expect(new Set(walked).size).toBe(walked.length);
    }
  });
});

describe("feed_photos filters and visibility", () => {
  const filters: [string, string, unknown[]][] = [
    ["batch", "p_batch := $1", [1998]],
    ["decade", "p_decade := $1", [1990]],
    ["house", "p_house := $1::public.photo_house", ["karve"]],
    ["occasion", "p_occasion := $1::public.occasion", ["trek"]],
    ["tagged school number", "p_school_number := $1", ["2005"]],
    ["uploader school number", "p_school_number := $1", ["2003"]],
  ];

  it.each(filters)("filtering by %s gives the same set as search_photos", async (_name, args, params) => {
    for (const who of everyone) {
      const listed = await feedIds(db, who, args, params);
      expect([...listed].sort()).toEqual(await search(who, args, params));
      expect(listed).toEqual(newestFirst(listed));
    }
  });

  it("shows a held photograph only to its uploader and to admins, exactly as search_photos does", async () => {
    const held = seeds.filter((shot) => shot.status !== "clear" && !shot.removed).map((shot) => shot.id);
    for (const who of everyone) expect([...(await feedIds(db, who))].sort()).toEqual(await search(who));
    expect(await feedIds(db, people.member)).not.toEqual(expect.arrayContaining(held));
    expect(await feedIds(db, people.admin)).toEqual(expect.arrayContaining(held));
    expect(await feedIds(db, people.uploader)).toContain(seeds[3]?.id);
  });

  it("never lists a removed photograph, and lists nothing to a member still waiting to be vouched for", async () => {
    const removed = seeds.filter((shot) => shot.removed).map((shot) => shot.id);
    for (const who of everyone) for (const shot of removed) expect(await feedIds(db, who)).not.toContain(shot);
    expect(await feedIds(db, people.pending)).toEqual([]);
  });

  it("carries the same columns as search_photos, tagged names included", async () => {
    const shape = async (fn: string) =>
      (await db.query<{ r: string }>(
        `select pg_get_function_result(oid) as r from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`,
        [fn],
      )).rows;
    expect(await shape("feed_photos")).toEqual(await shape("search_photos"));
    const row = (await asMember<{ tagged_usernames: string[] }>(db, people.member,
      `select tagged_usernames from public.feed_photos() where id = $1`, [taggedShot])).rows[0];
    expect(row?.tagged_usernames).toEqual(["Gopal"]);
  });
});

describe("feed_photos limits and grants", () => {
  it(`refuses more than ${PHOTO_PAGE_MAX} photographs in one call, and fewer than one`, async () => {
    expect(await feedIds(db, people.admin, `p_limit := ${PHOTO_PAGE_MAX}`)).toHaveLength(7);
    await expect(feedIds(db, people.admin, `p_limit := ${PHOTO_PAGE_MAX + 1}`)).rejects.toThrow(/limit/);
    await expect(feedIds(db, people.admin, `p_limit := 0`)).rejects.toThrow(/limit/);
    expect(await feedIds(db, people.admin, `p_limit := 3`)).toHaveLength(3);
  });

  it("refuses anon, and is granted to authenticated only", async () => {
    await db.exec("begin");
    await db.exec("set local role anon");
    await expect(db.query(`select id from public.feed_photos()`)).rejects.toThrow(/permission denied/);
    await db.exec("rollback");
    const acl = (await db.query<{ acl: string[] }>(
      `select (select array_agg(a::text order by a::text) from unnest(proacl) a) as acl from pg_proc where proname = 'feed_photos'`,
    )).rows[0]?.acl ?? [];
    expect(acl.filter((entry) => !entry.startsWith("postgres="))).toEqual([expect.stringMatching(/^authenticated=X\//)]);
  });

  it("runs as the caller with an empty search path, so the row rules decide", async () => {
    const fn = (await db.query<{ prosecdef: boolean; proconfig: string[] }>(
      `select prosecdef, proconfig from pg_proc where proname = 'feed_photos' and pronamespace = 'public'::regnamespace`,
    )).rows;
    expect(fn).toEqual([{ prosecdef: false, proconfig: ['search_path=""'] }]);
  });

  it("has the posted-order index over photographs not removed", async () => {
    const index = (await db.query<{ def: string }>(
      `select pg_get_indexdef(indexrelid) as def from pg_index where indexrelid = 'public.photos_feed_order_idx'::regclass`,
    )).rows[0]?.def;
    expect(index).toMatch(/\(created_at DESC, id DESC\) WHERE \(deleted_at IS NULL\)/);
  });

  it("can be applied twice without error or change", async () => {
    const def = async () => (await db.query(`select pg_get_functiondef('public.feed_photos'::regproc) as d`)).rows;
    const was = await def();
    await db.exec(feedOrderUp());
    expect(await def()).toEqual(was);
  });
});

describe("the rollback", () => {
  it("drops the function and the index, is safe to run twice, and leaves search_photos working", async () => {
    await undone.exec(feedOrderDown());
    const left = (await undone.query<{ f: string | null; i: string | null }>(
      `select to_regprocedure('public.feed_photos(integer,integer,public.photo_house,public.occasion,text,timestamptz,uuid,integer)')::text as f,
              to_regclass('public.photos_feed_order_idx')::text as i`,
    )).rows[0];
    expect(left).toEqual({ f: null, i: null });
    expect((await idsOf(undone, people.member, `select id from public.search_photos()`)).length).toBeGreaterThan(0);
    expect(await idsOf(undone, people.member, `select id from public.search_photos()`)).toEqual(await search(people.member));
  });
});
