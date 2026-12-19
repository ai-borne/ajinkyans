import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "./constants";
import { asMember, block, idsOf, openReportsWorld, people, resetReports, shots, unblock } from "./reports-blocks-fixture";

// Phase 8: a member blocks another; the blocked member's photographs and notices disappear for the blocker only, and
// nobody can learn who blocked them.
let db: PGlite;

beforeAll(async () => {
  db = await openReportsWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(() => resetReports(db));

const tableIds = (who: string) => idsOf(db, who, `select id from public.photos`);
const feedIds = (who: string) => idsOf(db, who, `select id from public.feed_photos()`);
// The image route reads one photograph by id through the member's own client: the same row rule decides.
const imageRead = async (who: string, photo: string) =>
  (await asMember(db, who, `select display_key, thumb_key, master_key, updated_at from public.photos where id = $1`, [photo])).rows;
const noticeKinds = async (who: string) =>
  (await asMember<{ kind: string }>(db, who, `select kind from public.notifications order by kind`)).rows.map((row) => row.kind);

describe("blocking hides the blocked member from the blocker", () => {
  it("in the photos table, feed_photos and the image route's read", async () => {
    expect(await feedIds(people.one)).toContain(shots.pestShot);
    await block(db, people.one, people.pest);
    expect(await tableIds(people.one)).not.toContain(shots.pestShot);
    expect(await feedIds(people.one)).not.toContain(shots.pestShot);
    expect(await imageRead(people.one, shots.pestShot)).toEqual([]);
    expect(await feedIds(people.one)).toContain(shots.clear);
  });

  it("in the bell: their like and tag notices disappear", async () => {
    expect(await noticeKinds(people.one)).toEqual([NOTICE_KINDS.like, NOTICE_KINDS.tag]);
    await block(db, people.one, people.pest);
    expect(await noticeKinds(people.one)).toEqual([]);
  });

  it("but not from anyone else", async () => {
    await block(db, people.one, people.pest);
    expect(await feedIds(people.two)).toContain(shots.pestShot);
    expect(await imageRead(people.admin, shots.pestShot)).toHaveLength(1);
    expect(await feedIds(people.pest)).toContain(shots.oneShot);
  });

  it("and unblocking brings everything back", async () => {
    await block(db, people.one, people.pest);
    await unblock(db, people.one, people.pest);
    expect(await feedIds(people.one)).toContain(shots.pestShot);
    expect(await noticeKinds(people.one)).toEqual([NOTICE_KINDS.like, NOTICE_KINDS.tag]);
  });

  it("stops the blocker liking or reporting the blocked member's photographs, since they can no longer read them", async () => {
    await block(db, people.one, people.pest);
    await expect(asMember(db, people.one, `insert into public.photo_likes (photo_id) values ($1)`, [shots.pestShot])).rejects.toThrow(
      /row-level security/,
    );
    const summary = await asMember(db, people.one, `select * from public.photo_like_summary(array[$1]::uuid[])`, [shots.pestShot]);
    expect(summary.rows).toEqual([]);
  });
});

describe("blocks are private to the blocker", () => {
  it("shows a member only their own blocks: the blocked member cannot see who blocked them", async () => {
    await block(db, people.one, people.pest);
    await block(db, people.two, people.pest);
    const own = async (who: string) => (await asMember(db, who, `select blocker_id, blocked_id from public.member_blocks`)).rows;
    expect(await own(people.one)).toEqual([{ blocker_id: people.one, blocked_id: people.pest }]);
    expect(await own(people.pest)).toEqual([]);
    expect(await own(people.admin)).toEqual([]);
  });

  it("fills in the blocker from the session; a block in another member's name, or of oneself, is refused", async () => {
    await expect(
      asMember(db, people.one, `insert into public.member_blocks (blocker_id, blocked_id) values ($1, $2)`, [people.two, people.pest]),
    ).rejects.toThrow(/permission denied/);
    await expect(block(db, people.one, people.one)).rejects.toThrow(/check constraint/);
  });

  it("blocking twice is a no-op; a member cannot remove another member's block; no updates; nothing for anon", async () => {
    await block(db, people.one, people.pest);
    await block(db, people.one, people.pest);
    await asMember(db, people.pest, `delete from public.member_blocks where blocked_id = $1`, [people.pest]);
    expect((await db.query(`select 1 from public.member_blocks`)).rows).toHaveLength(1);
    await expect(asMember(db, people.one, `update public.member_blocks set blocked_id = $1`, [people.two])).rejects.toThrow(
      /permission denied/,
    );
    await db.exec("begin; set local role anon");
    await expect(db.query(`select * from public.member_blocks`)).rejects.toThrow(/permission denied/);
    await db.exec("rollback");
  });

  it("refuses a block from a pending member", async () => {
    await expect(block(db, people.pending, people.pest)).rejects.toThrow(/row-level security/);
  });

  it("goes with either member's account", async () => {
    await block(db, people.two, people.three);
    await block(db, people.three, people.two);
    await block(db, people.one, people.two);
    await db.exec("begin");
    try {
      await db.query(`delete from auth.users where id = $1`, [people.three]);
      const left = await db.query(`select blocker_id, blocked_id from public.member_blocks`);
      expect(left.rows).toEqual([{ blocker_id: people.one, blocked_id: people.two }]);
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("search_photos", () => {
  it("is gone, with its index, so the block rule is proven on the one feed function", async () => {
    const left = (await db.query<{ fn: number; idx: string | null }>(
      `select (select count(*)::int from pg_proc where proname = 'search_photos') as fn,
              to_regclass('public.photos_capture_order_idx')::text as idx`,
    )).rows[0];
    expect(left).toEqual({ fn: 0, idx: null });
  });
});
