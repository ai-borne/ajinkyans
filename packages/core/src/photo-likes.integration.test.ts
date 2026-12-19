import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTICE_KINDS, PHOTO_PAGE_MAX } from "./constants";
import { allLikes, asMember, like, likeSql, openLikesWorld, people, photoLikesUp, shots, summary, unlike } from "./photo-likes-fixture";

// Phase 6: who may like, unlike and read likes, and what the like summary tells each member.
let db: PGlite;

beforeAll(async () => {
  db = await openLikesWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

const reset = () => db.exec(`delete from public.photo_likes; delete from public.notifications where kind = '${NOTICE_KINDS.like}'`);
const ownLikes = async (who: string) =>
  (await asMember<{ photo_id: string; profile_id: string }>(db, who, `select photo_id, profile_id from public.photo_likes`)).rows;

describe("liking and unliking", () => {
  it("lets a vouched member like a clear photograph once; a second like is a no-op, not an error; unlike removes it", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await like(db, people.member, shots.clear);
    expect(await allLikes(db)).toEqual([{ photo_id: shots.clear, profile_id: people.member }]);
    await unlike(db, people.member, shots.clear);
    expect(await allLikes(db)).toEqual([]);
  });

  it("fills in the liker from the session, and refuses a like written in another member's name", async () => {
    await reset();
    await expect(
      asMember(db, people.member, `insert into public.photo_likes (photo_id, profile_id) values ($1, $2)`, [shots.clear, people.other]),
    ).rejects.toThrow(/permission denied/);
    expect(await allLikes(db)).toEqual([]);
  });

  it("refuses a like on a held photograph, even from its uploader and an admin", async () => {
    await reset();
    for (const who of [people.member, people.uploader, people.admin]) {
      await expect(like(db, who, shots.held)).rejects.toThrow(/row-level security/);
    }
  });

  it("refuses a like on a removed photograph, and from a member still waiting to be vouched for", async () => {
    await reset();
    await expect(like(db, people.member, shots.removed)).rejects.toThrow(/row-level security/);
    await expect(like(db, people.pending, shots.clear)).rejects.toThrow(/row-level security/);
    expect(await allLikes(db)).toEqual([]);
  });

  it("refuses a like on a photograph that does not exist", async () => {
    await expect(like(db, people.member, "00000000-0000-4000-8000-000000000699")).rejects.toThrow();
  });

  it("shows a member only their own likes, and never lets them remove another member's", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await like(db, people.other, shots.clear);
    expect(await ownLikes(people.member)).toEqual([{ photo_id: shots.clear, profile_id: people.member }]);
    expect(await ownLikes(people.admin)).toEqual([]);
    await asMember(db, people.member, `delete from public.photo_likes where profile_id = $1`, [people.other]);
    expect(await allLikes(db)).toHaveLength(2);
  });

  it("allows no updates to a like", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await expect(
      asMember(db, people.member, `update public.photo_likes set photo_id = $1 where photo_id = $2`, [shots.spare, shots.clear]),
    ).rejects.toThrow(/permission denied/);
  });

  it("refuses anon everything: the table and the summary", async () => {
    await db.exec("begin");
    await db.exec("set local role anon");
    await expect(db.query(`select * from public.photo_likes`)).rejects.toThrow(/permission denied/);
    await db.exec("rollback");
    await db.exec("begin");
    await db.exec("set local role anon");
    await expect(db.query(`select * from public.photo_like_summary(array[$1]::uuid[])`, [shots.clear])).rejects.toThrow(
      /permission denied/,
    );
    await db.exec("rollback");
  });
});

describe("the like summary", () => {
  it("counts every like and says whether the caller liked it", async () => {
    await reset();
    for (const who of [people.member, people.other, people.admin]) await like(db, who, shots.clear);
    await like(db, people.other, shots.memberClear);
    expect(await summary(db, people.member, [shots.clear, shots.memberClear, shots.spare])).toEqual([
      { photo_id: shots.clear, like_count: 3, liked_by_me: true },
      { photo_id: shots.memberClear, like_count: 1, liked_by_me: false },
      { photo_id: shots.spare, like_count: 0, liked_by_me: false },
    ]);
    expect(await summary(db, people.uploader, [shots.clear])).toEqual([
      { photo_id: shots.clear, like_count: 3, liked_by_me: false },
    ]);
  });

  it("returns nothing for a photograph the caller cannot read: held, removed, or any for a pending member", async () => {
    expect(await summary(db, people.member, [shots.held, shots.removed])).toEqual([]);
    expect(await summary(db, people.pending, [shots.clear, shots.spare])).toEqual([]);
    expect((await summary(db, people.uploader, [shots.held]))[0]).toEqual({ photo_id: shots.held, like_count: 0, liked_by_me: false });
  });

  it("never says who liked: only the photograph, the count and the caller's own like", async () => {
    const columns = (
      await db.query<{ r: string }>(`select pg_get_function_result('public.photo_like_summary'::regproc) as r`)
    ).rows[0]?.r;
    expect(columns).toBe("TABLE(photo_id uuid, like_count integer, liked_by_me boolean)");
  });

  it(`answers for up to ${PHOTO_PAGE_MAX} ids and refuses more`, async () => {
    const many = (count: number) => [shots.clear, ...Array.from({ length: count - 1 }, () => shots.spare)];
    expect(await summary(db, people.member, many(PHOTO_PAGE_MAX))).toHaveLength(2);
    await expect(summary(db, people.member, many(PHOTO_PAGE_MAX + 1))).rejects.toThrow(/at most/);
    await expect(
      asMember(db, people.member, `select * from public.photo_like_summary(null)`),
    ).rejects.toThrow(/at most/);
    expect(await summary(db, people.member, [])).toEqual([]);
  });
});

describe("likes follow what they belong to", () => {
  it("are removed with their photograph", async () => {
    await reset();
    await like(db, people.member, shots.spare);
    await db.exec("begin");
    await db.query(`delete from public.photos where id = $1`, [shots.spare]);
    expect(await allLikes(db)).toEqual([]);
    await db.exec("rollback");
  });

  it("are removed with the member who liked, together with the notices they caused", async () => {
    await reset();
    await like(db, people.leaver, shots.clear);
    await like(db, people.member, shots.clear);
    await db.exec("begin");
    await db.query(`delete from auth.users where id = $1`, [people.leaver]);
    expect(await allLikes(db)).toEqual([{ photo_id: shots.clear, profile_id: people.member }]);
    const notices = await db.query(`select 1 from public.notifications where actor_id = $1`, [people.leaver]);
    expect(notices.rows).toEqual([]);
    await db.exec("rollback");
  });
});

describe("the table itself", () => {
  it("has row security on and forced, an index on photo_id, and one like per member per photograph", async () => {
    const table = (await db.query<{ on: boolean; forced: boolean }>(
      `select relrowsecurity as on, relforcerowsecurity as forced from pg_class where oid = 'public.photo_likes'::regclass`,
    )).rows[0];
    expect(table).toEqual({ on: true, forced: true });
    const indexes = (await db.query<{ d: string }>(
      `select pg_get_indexdef(indexrelid) as d from pg_index where indrelid = 'public.photo_likes'::regclass order by 1`,
    )).rows.map((row) => row.d);
    expect(indexes).toEqual(
      expect.arrayContaining([expect.stringMatching(/\(photo_id\)$/), expect.stringMatching(/\(photo_id, profile_id\)$/)]),
    );
  });

  it("grants members only reading, liking with a photograph id, and unliking; nothing to anon", async () => {
    const grants = (await db.query<{ g: string; p: string }>(
      `select grantee as g, privilege_type as p from information_schema.role_table_grants
       where table_schema = 'public' and table_name = 'photo_likes' and grantee in ('authenticated', 'anon') order by 1, 2`,
    )).rows;
    expect(grants).toEqual([{ g: "authenticated", p: "DELETE" }]);
    const columns = (await db.query<{ c: string; p: string }>(
      `select column_name as c, privilege_type as p from information_schema.column_privileges
       where table_schema = 'public' and table_name = 'photo_likes' and grantee = 'authenticated' order by 2, 1`,
    )).rows;
    expect(columns).toEqual([
      { c: "photo_id", p: "INSERT" },
      { c: "created_at", p: "SELECT" },
      { c: "photo_id", p: "SELECT" },
      { c: "profile_id", p: "SELECT" },
    ]);
  });

  it("can be applied twice without error or change", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await db.exec(photoLikesUp());
    expect(await allLikes(db)).toEqual([{ photo_id: shots.clear, profile_id: people.member }]);
    await expect(asMember(db, people.member, likeSql, [shots.clear])).resolves.toBeDefined();
  });
});
