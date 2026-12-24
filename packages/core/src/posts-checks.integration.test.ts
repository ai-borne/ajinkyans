import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import {
  apart, burst, changedFunctions, crowd, groupOf, groupsOf, openPostsWorld, postFunctions, postsDown, postsPost, postsPre, postsUp, shots,
} from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { MAX_PHOTOS_PER_POST } from "./constants";

// Phase 8b's migration: what it does to the photographs already there, the read-only queries run before and after it, and
// the rollback, tested like code on a database with Supabase's real default grants.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
// Each database is compared with itself, because each was filled at its own moment.
let rowsAt: { after: unknown[]; undone: unknown[] };
let kept: string[];
beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openPostsWorld({ migrated: false })));
  rowsAt = { after: await photoRows(after), undone: await photoRows(undone) };
  kept = keep(await runChecks(after, postsPre()));
  await after.exec(postsUp());
  await after.exec(postsUp());
  await undone.exec(postsUp());
  await undone.exec(postsDown());
  await undone.exec(postsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

type Fn = { fn: string };
type Catalogue = { functions: Fn[]; triggers: string[] };
const read = async (db: PGlite) => (await catalogue(db)) as Catalogue;
const photoRows = async (db: PGlite) =>
  (await db.query(`select id, uploader_id, batch_year, house, occasion, occasion_note, created_at, updated_at::text, deleted_at, moderation_status from public.photos order by id`)).rows;

describe("the photographs already there", () => {
  it("puts every one in exactly one post, and changes nothing else about any of them, its version included", async () => {
    expect(await photoRows(after)).toEqual(rowsAt.after);
    const groups = await groupsOf(after);
    const all = (await after.query<{ id: string }>(`select id from public.photos order by id`)).rows.map(({ id }) => id);
    expect(groups.flat().sort()).toEqual(all);
    const posts = await after.query<{ n: number }>(`select count(*)::int as n from public.posts`);
    expect(posts.rows[0]!.n).toBe(groups.length);
  });

  it("puts one member's photographs with the same details, within ten minutes of the first, in one post in the order they came", async () => {
    expect(await groupOf(after, burst[0]!)).toEqual(burst);
  });

  it("gives a post of its own to one a second too late, with other words, by somebody else, or removed", async () => {
    for (const id of Object.values(apart)) expect({ id, group: await groupOf(after, id) }).toEqual({ id, group: [id] });
    for (const id of Object.values(shots)) expect(await groupOf(after, id)).toEqual([id]);
  });

  it("starts another post when one is full", async () => {
    expect(await groupOf(after, crowd[0]!)).toEqual(crowd.slice(0, MAX_PHOTOS_PER_POST));
    expect(await groupOf(after, crowd.at(-1)!)).toEqual(crowd.slice(MAX_PHOTOS_PER_POST));
  });

  it("gives each post its photographs' details and the first one's time, and removes the posts whose photographs are all removed", async () => {
    const { rows } = await after.query(
      `select o.caption, o.batch_year, o.occasion, o.created_at = p.created_at as same_time, o.post_key from public.posts o join public.photos p on p.id = $1 and p.post_id = o.id`,
      [burst[0]],
    );
    expect(rows).toEqual([{ caption: "Sports day", batch_year: 1998, occasion: "sports", same_time: true, post_key: null }]);
    const removed = await after.query<{ id: string }>(`select p.id from public.posts o join public.photos p on p.post_id = o.id where o.deleted_at is not null order by 1`);
    const gone = await after.query<{ id: string }>(`select id from public.photos where deleted_at is not null order by 1`);
    expect(removed.rows).toEqual(gone.rows);
  });
});

describe("the migration, even run twice", () => {
  it("adds six functions and changes two, and touches no other", async () => {
    const old = new Set((await read(before)).functions.map((fn) => JSON.stringify(fn)));
    const names = (await read(after)).functions.filter((fn) => !old.has(JSON.stringify(fn))).map(({ fn }) => fn.slice(0, fn.indexOf("(")));
    expect(names.sort()).toEqual([...postFunctions, ...changedFunctions].sort());
    expect((await read(after)).functions).toHaveLength(old.size + postFunctions.length);
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    onlyReads(postsPre());
    const rows = await runChecks(before, postsPre());
    expect(oks(rows)).toHaveLength(4);
    expect(failing(rows)).toEqual([]);
  });

  it("prints the grouping, one row for each post, with who, how many, when, and the words", async () => {
    const rows = (await runChecks(before, postsPre())).filter((row) => row.check.startsWith("POST"));
    expect(rows).toHaveLength((await groupsOf(after)).length);
    expect(rows.map((row) => `${row.check} ${row.detail}`)).toContain(
      "POST: Ravi 5 photographs | 01 Aug 2024 15:30:00 to 15:40:00 India time | batch 1998 | - | sports | caption: Sports day",
    );
    expect(rows.filter((row) => row.detail.endsWith("REMOVED"))).toHaveLength(3);
  });

  it("finds it with the migration's own query", () => {
    const walk = (sql: string) => {
      const from = sql.indexOf("listed as (");
      return sql.slice(from, sql.indexOf(") joins", from)).replace("where p.post_id is null", "").replace(/\s+/g, " ");
    };
    expect(walk(postsPre())).toBe(walk(postsUp()));
  });

  it("warns once the migration is applied", async () => {
    expect(failing(await runChecks(after, postsPre()))).toEqual([1, 2]);
  });
});

describe("the post-check", () => {
  it("only reads, says ok to every check, and carries the pre-check's KEEP rows, the grouping among them", async () => {
    onlyReads(postsPost());
    const rows = await runChecks(after, postsPost());
    expect(oks(rows)).toHaveLength(14);
    expect(failing(rows)).toEqual([]);
    expect(keep(rows)).toEqual(kept);
    expect(kept).toHaveLength(5);
  });

  it("says not ok when something is not as the migration leaves it", async () => {
    const changes: [string, number][] = [
      [`update public.posts set caption = 'other' where id = (select post_id from public.photos where id = '${burst[0]}')`, 2],
      [`create policy posts_insert on public.posts for insert to authenticated with check (true)`, 3],
      [`grant select (post_key) on public.posts to authenticated`, 4],
      [`grant delete on public.posts to authenticated`, 4],
      [`drop index public.posts_feed_idx`, 5],
      [`alter table public.photos disable trigger photos_touch_updated_at`, 6],
      [`grant execute on function public.shared_posts(text, timestamptz, uuid, integer, uuid) to authenticated`, 8],
      [`grant execute on function public.remove_post(uuid) to anon`, 10],
    ];
    for (const [change, row] of changes) {
      await after.exec("begin");
      try {
        await after.exec(change);
        // runChecks opens its own transaction, so the query is run here inside this one.
        const rows = (await after.query<{ n: number; ok: boolean | null }>(postsPost())).rows;
        expect({ change, failing: rows.filter(({ ok }) => ok === false).map(({ n }) => n) }).toEqual({ change, failing: [row] });
      } finally {
        await after.exec("rollback");
      }
    }
  });
});

describe("the rollback", () => {
  it("leaves the database as it was, even run twice", async () => {
    const [was, is] = [await read(before), await read(undone)];
    expect(is.functions).toEqual(was.functions);
    expect([...is.triggers].sort()).toEqual([...was.triggers].sort());
    expect(is).toEqual({ ...was, triggers: is.triggers });
    expect(await photoRows(undone)).toEqual(rowsAt.undone);
    expect(failing(await runChecks(undone, postsPre()))).toEqual([]);
  });

  it("gives a caption written since back to its photographs, without moving their version", async () => {
    await after.exec("begin");
    try {
      await after.exec(`update public.photos set occasion_note = null where id = '${burst[2]}'`);
      const version = () => after.query(`select updated_at::text as at from public.photos where id = '${burst[2]}'`);
      const { rows } = await version();
      await after.exec(postsDown());
      expect((await version()).rows).toEqual(rows);
      expect((await after.query(`select occasion_note from public.photos where id = '${burst[2]}'`)).rows).toEqual([{ occasion_note: "Sports day" }]);
    } finally {
      await after.exec("rollback");
    }
  });
});
