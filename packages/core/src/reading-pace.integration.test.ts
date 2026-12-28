import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, READING_PACE, REMOVALS_ALERT } from "./constants";
import { readSupabase } from "./definer-chain-fixture";
import { failingAfter, openWorld } from "./phase-19b-fixture";
import { callers, codeOf, people, photoNo, runAs, story, uploadSql, type Caller } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { SLOW_DOWN_CODE } from "./database-refusals";

// A member reads other members through the app's own lists, a page at a time and at the pace of a person. The table itself gives them
// their own row and no other. The server can ask how many read faster, and for two more counts, and hears no name.
const NAME = "20270102140000_reading_pace";
const [up, down, pre, post] = [`migrations/${NAME}.sql`, `rollbacks/${NAME}.down.sql`, `checks/${NAME}.pre.sql`, `checks/${NAME}.post.sql`].map(readSupabase) as [string, string, string, string];
let before: PGlite;
let after: PGlite;
// Vouching is off on the live site, so everybody with a profile is let in.
const open = "update public.app_flags set enabled = false;";

beforeAll(async () => {
  [before, after] = await Promise.all([openWorld("close", { migrated: true }), openWorld("close", { migrated: true })]);
  await after.exec(up);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

const at = (path: string) => `select set_config('request.path', '${path}', true);`;
const paced = (pages: number, hour = "date_trunc('hour', now())") => `insert into public.reading_pace (member_id, hour, pages) values ('${callers.member}', ${hour}, ${pages});`;
const FEED = "select * from public.feed_posts()";
const LISTS = {
  feed_posts: FEED,
  feed_photos: "select * from public.feed_photos()",
  held_photos: "select * from public.held_photos()",
  notices_page: "select * from public.notices_page()",
  blocked_members: "select * from public.blocked_members()",
};

describe("reading the table of members itself", () => {
  const direct = "select id from public.profiles order by id";
  it.each(["newcomer", "pending", "member", "admin"] as Caller[])("gives a %s their own row and nobody else's, however it is asked for", async (as) => {
    const own = await runAs(after, as, `select id from public.profiles where id = '${callers[as]}'`);
    for (const path of ["", "/profiles", "/rest/v1/profiles", "/photos", "/rpc/graphql", "/rpc/feed_posts/profiles", "/xrpc/feed_posts"]) {
      expect(await runAs(after, as, direct, open + at(path)), path).toEqual(own);
    }
  });

  it("gives the tags a member made, and no others", async () => {
    const tags = "select photo_id, school_number from public.photo_tags";
    const { rows } = await after.query(`${tags} where created_by = $1`, [callers.member]);
    expect(rows.length).toBeGreaterThan(0);
    expect(await runAs(after, "member", tags, open + at("/photo_tags"))).toHaveLength(rows.length);
  });

  it("still saves a tag and says which, and still counts everybody's against the photograph's limit", async () => {
    await story(after, async () => {
      await after.exec(uploadSql(photoNo(95), people.ravi, null).replace("'pending'", "'clear'"));
      await after.exec(`insert into public.photo_tags (photo_id, school_number, created_by) select '${photoNo(95)}', (70000 + n)::text, '${people.ravi}' from generate_series(1, ${MAX_TAGS_PER_PHOTO - 1}) n`);
      await after.query("select set_config('request.jwt.claim.sub', $1, true)", [callers.member]);
      await after.exec("set local role authenticated");
      const tag = (number: string) => after.query(`insert into public.photo_tags (photo_id, school_number, created_by) values ('${photoNo(95)}', '${number}', '${callers.member}') on conflict (photo_id, school_number) do nothing returning school_number`);
      expect((await tag("70001")).rows).toEqual([]);
      expect((await tag("80001")).rows).toEqual([{ school_number: "80001" }]);
      expect(await codeOf(tag("80002"))).toBe(DB_ERROR_CODES.tagsFull);
    });
  });
});

describe("the app's own lists", () => {
  it.each(Object.entries(LISTS))("%s shows every kind of member exactly what it did", async (name, sql) => {
    for (const as of ["newcomer", "pending", "member", "admin"] as Caller[]) {
      for (const setup of ["", open]) {
        // The same rows under the rules as they were: the undo runs first, inside the reading that is then rolled back.
        const was = await codeOrRows(after, as, sql, setup + down + at(`/rpc/${name}`));
        expect(await codeOrRows(after, as, sql, setup + at(`/rpc/${name}`)), as).toEqual(was);
      }
    }
  });
  const codeOrRows = (db: PGlite, as: Caller, sql: string, setup: string) => runAs(db, as, sql, setup).catch((error: { code?: string }) => error.code);

  it("gives an admin the hundred photographs that have waited longest, and no more", async () => {
    // The limits on uploads are not what this is about, so the triggers are left out.
    const many = `set local session_replication_role = replica; insert into public.photos (id, uploader_id, display_key, master_key, upload_key, batch_year, moderation_status, created_at)
      select id, '${people.ravi}', 'photos/' || id || '/display.webp', 'photos/' || id || '/master.jpg', gen_random_uuid(), 2004, 'pending', now() + n * interval '1 second'
      from (select n, gen_random_uuid() as id from generate_series(1, 120) n) x; set local session_replication_role = origin;`;
    const held = await runAs<{ created_at: Date }>(after, "admin", LISTS.held_photos, many + at("/rpc/held_photos"));
    expect(held).toHaveLength(100);
    const times = held.map(({ created_at }) => Number(created_at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("who waits to be confirmed is a page at a time, with only what the screen shows, for those who may see it", async () => {
    const waiting = (args = "", as: Caller = "member", setup = "") => runAs<{ id: string; created_at: string }>(after, as, `select * from public.pending_members(${args})`, at("/rpc/pending_members") + setup);
    const all = await waiting();
    expect(all.map(({ id }) => id)).toContain(people.pending);
    expect(Object.keys(all[0]!)).toEqual(["id", "username", "school_number", "joining_year", "passout_year", "created_at"]);
    const [first] = await waiting("p_limit := 1");
    expect(first).toEqual(all[0]);
    const next = await waiting(`p_cursor_id := '${first!.id}', p_cursor_created_at := (select created_at from public.profiles where id = '${first!.id}')`);
    expect(next).toEqual(all.slice(1));
    expect(await waiting("p_school_number := '5004'")).toHaveLength(1);
    // One who still waits sees no one but themselves.
    expect((await waiting("", "pending")).map(({ id }) => id)).toEqual([callers.pending]);
    expect(await codeOf(waiting("p_limit := 51"))).toBe("22023");
    expect(await codeOf(waiting("", "visitor"))).toBe("42501");
  });
});

describe("a member's pace", () => {
  const paceAfter = async (setup: string, reads = [FEED]) => {
    let row: unknown;
    await story(after, async () => {
      await after.exec(open + at("/rpc/feed_posts") + setup);
      await after.query("select set_config('request.jwt.claim.sub', $1, true)", [callers.member]);
      await after.exec("set local role authenticated");
      for (const read of reads) await after.query(read);
      await after.exec("reset role");
      row = (await after.query(`select pages, hour = date_trunc('hour', now()) as this_hour, fast_at is not null as fast from public.reading_pace where member_id = '${callers.member}'`)).rows[0];
    });
    return row;
  };

  it("counts one page for one request, though two row rules ask, and starts again each hour", async () => {
    expect(await paceAfter("")).toEqual({ pages: 1, this_hour: true, fast: false });
    expect(await paceAfter(paced(41))).toEqual({ pages: 42, this_hour: true, fast: false });
    expect(await paceAfter(paced(599, "date_trunc('hour', now()) - interval '1 hour'"))).toEqual({ pages: 1, this_hour: true, fast: false });
  });

  it("counts nothing for a member's own row", async () => {
    expect(await paceAfter(at("/profiles"), ["select * from public.profiles", "select * from public.viewer_context()"])).toBeUndefined();
  });

  it("is noted at the number that is reported, and stopped at the limit until the hour is over", async () => {
    expect(READING_PACE).toEqual({ alert: 300, limit: 600 });
    expect(await paceAfter(paced(READING_PACE.alert - 1))).toEqual({ pages: READING_PACE.alert, this_hour: true, fast: true });
    expect(await paceAfter(paced(READING_PACE.limit - 1))).toMatchObject({ pages: READING_PACE.limit });
    expect(SLOW_DOWN_CODE).toBe("PT429");
    expect(await codeOf(paceAfter(paced(READING_PACE.limit)))).toBe(SLOW_DOWN_CODE);
  });

  it("is nobody's to read or to change, and goes with the account", async () => {
    for (const as of ["visitor", "member", "admin", "server"] as (Caller | "server")[]) {
      for (const sql of ["select * from public.reading_pace", "delete from public.reading_pace", "update public.reading_pace set pages = 0"]) {
        expect(await codeOf(runAs(after, as, sql)), `${as}: ${sql}`).toBe("42501");
      }
    }
    await story(after, async () => {
      await after.exec(paced(5) + `delete from auth.users where id = '${callers.member}';`);
      expect((await after.query("select 1 from public.reading_pace")).rows).toEqual([]);
    });
  });
});

describe("what the server is told once an hour", () => {
  const counts = async (setup: string) => (await runAs(after, "server", "select * from public.unusual_activity()", setup))[0];
  const nothing = { new_admins: 0, most_removals: 0, fast_readers: 0 };
  const removed = (id: string, ago: string) => `update public.photos set deleted_at = now() - interval '${ago}', deleted_by = '${people.ravi}' where id = '${id}';`;

  it("is three counts of the last hour, and no name", async () => {
    expect(await counts("")).toEqual(nothing);
    expect(await counts(`select set_config('ajinkyans.privileged', '1', true); update public.profiles set role = 'admin' where id = '${people.ravi}';`)).toEqual({ ...nothing, new_admins: 1 });
    expect(await counts(paced(300) + "update public.reading_pace set fast_at = now();")).toEqual({ ...nothing, fast_readers: 1 });
    expect(await counts(paced(300) + "update public.reading_pace set fast_at = now() - interval '66 minutes';")).toEqual(nothing);
  });

  it("counts the most photographs that one person removed, not everybody's together", async () => {
    const three = [1, 2, 3].map((n) => uploadSql(photoNo(90 + n), people.ravi, null) + ";").join("");
    expect(await counts(three + removed(photoNo(91), "5 minutes") + removed(photoNo(92), "5 minutes") + removed(photoNo(93), "2 hours"))).toEqual({ ...nothing, most_removals: 2 });
    expect(await counts(three + removed(photoNo(91), "5 minutes") + removed(photoNo(92), "5 minutes") + `update public.photos set deleted_by = '${people.mira}' where id = '${photoNo(92)}';`)).toEqual({ ...nothing, most_removals: 1 });
    expect(REMOVALS_ALERT).toBe(30);
  });

  it("is refused to everybody else", async () => {
    for (const as of ["visitor", "member", "admin"] as Caller[]) expect(await codeOf(runAs(after, as, "select * from public.unusual_activity()"))).toBe("42501");
  });
});

describe("the change and its checks", () => {
  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [pre, post]) onlyReads(sql);
    const live = async (db: PGlite, check: string) => {
      let rows: Awaited<ReturnType<typeof runChecks>> = [];
      await story(db, async () => {
        await db.exec(open);
        rows = await runChecks(db, check);
      });
      return rows;
    };
    const [first, last] = [await live(before, pre), await live(after, post)];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([3, 6]);
    expect(keep(last)).toEqual(keep(first));
    expect(keep(last)).toHaveLength(2);
    expect(failing(await runChecks(before, pre))).toEqual([2]);
    expect(await failingAfter(after, pre, open + down)).toEqual([]);
    expect(await failingAfter(before, post, "select 1")).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("is safe to run twice, and so is the undo", async () => {
    await story(after, async () => {
      for (const sql of [up, down, down, up]) await after.exec(sql);
      expect(failing(await runChecks(after, post))).toEqual([]);
    });
  });

  it.each([
    [up.replaceAll("600", "6000"), [1]],
    ["alter function public.may_read_members() security invoker", [1]],
    ["grant execute on function public.unusual_activity() to authenticated", [2]],
    ["grant execute on function public.pending_members(text, timestamptz, uuid, integer) to anon", [2]],
    ["alter policy profiles_select on public.profiles using (public.is_vouched())", [3]],
    ["create policy more on public.photo_tags for select to authenticated using (true)", [3]],
    ["grant select on public.reading_pace to authenticated", [4]],
    ["alter function public.notices_page stable", [5]],
    ["drop index public.profiles_pending_idx", [6]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post, change)).toEqual(rows);
  });
});
