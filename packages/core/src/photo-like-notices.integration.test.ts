import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "./constants";
import { asMember, like, likeNotices, openLikesWorld, people, photoLikesDown, shots, unlike } from "./photo-likes-fixture";

// Phase 6: the uploader hears once per liker per photograph, never by email, and the rollback takes it all away again.
let db: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [db, undone] = await Promise.all([openLikesWorld({ migrated: true }), openLikesWorld({ migrated: true })]);
}, 120_000);
afterAll(async () => {
  await Promise.all([db?.close(), undone?.close()]);
});

const reset = () => db.exec(`delete from public.photo_likes; delete from public.notifications where kind = '${NOTICE_KINDS.like}'`);
const notice = (liker: string, photo = shots.clear, uploader = people.uploader) => ({
  user_id: uploader,
  actor_id: liker,
  photo_id: photo,
  email_status: null,
  school_number: null,
});

describe("like notices", () => {
  it("gives the uploader one notice per liker, naming the liker as actor, and none for liking their own", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await like(db, people.other, shots.clear);
    await like(db, people.uploader, shots.clear);
    await like(db, people.member, shots.memberClear);
    expect(await likeNotices(db)).toEqual([notice(people.member), notice(people.other)]);
  });

  it("sends nothing again after unlike and like, and nothing for a second like", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await unlike(db, people.member, shots.clear);
    await like(db, people.member, shots.clear);
    await like(db, people.member, shots.clear);
    expect(await likeNotices(db)).toEqual([notice(people.member)]);
  });

  it("is seen only by the uploader: the liker and others cannot read it", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    const seen = async (who: string) =>
      (await asMember<{ kind: string }>(db, who, `select kind from public.notifications where kind = $1`, [NOTICE_KINDS.like])).rows;
    expect(await seen(people.uploader)).toEqual([{ kind: NOTICE_KINDS.like }]);
    expect(await seen(people.member)).toEqual([]);
    expect(await seen(people.admin)).toEqual([]);
  });

  it("is never picked for email: it has no email status, and the tag email sender never sees it", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    expect((await likeNotices(db)).every((row) => row.email_status === null)).toBe(true);
    const candidates = await asMember(db, people.member, `select * from public.tag_email_candidates($1)`, [shots.clear]);
    expect(candidates.rows).toEqual([]);
    const sent = await asMember<{ n: number }>(db, people.member, `select public.tag_emails_sent_today() as n`);
    expect(sent.rows[0]?.n).toBe(0);
  });

  it("leaves tag notices alone", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    const tags = await db.query(`select user_id, kind from public.notifications where kind = $1`, [NOTICE_KINDS.tag]);
    expect(tags.rows).toEqual([{ user_id: people.member, kind: NOTICE_KINDS.tag }]);
  });

  it("cannot be written by a member directly", async () => {
    await expect(
      asMember(db, people.member, `insert into public.notifications (user_id, kind, photo_id, actor_id) values ($1, $2, $3, $4)`, [
        people.uploader,
        NOTICE_KINDS.like,
        shots.clear,
        people.member,
      ]),
    ).rejects.toThrow(/permission denied|row-level security/);
  });

  it("is held to one per liker per photograph by a unique rule, whatever writes it", async () => {
    await reset();
    await like(db, people.member, shots.clear);
    await expect(
      db.query(`insert into public.notifications (user_id, kind, photo_id, actor_id) values ($1, $2, $3, $4)`, [
        people.uploader,
        NOTICE_KINDS.like,
        shots.clear,
        people.member,
      ]),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("the rollback", () => {
  const counts = async (target: PGlite) =>
    (await target.query<{ photos: number; tags: number; notices: number }>(
      `select (select count(*)::int from public.photos) as photos,
              (select count(*)::int from public.photo_tags) as tags,
              (select count(*)::int from public.notifications where kind = '${NOTICE_KINDS.tag}') as notices`,
    )).rows[0];

  it("drops the trigger, the notice rule, like notices, the summary and the table; leaves photographs and tag notices", async () => {
    await like(undone, people.member, shots.clear);
    const before = await counts(undone);
    await undone.exec(photoLikesDown());
    await undone.exec(photoLikesDown());
    const left = (await undone.query<Record<string, string | null>>(
      `select to_regclass('public.photo_likes')::text as tbl,
              to_regprocedure('public.photo_like_summary(uuid[])')::text as summary,
              to_regprocedure('public.notify_photo_like()')::text as notify,
              to_regclass('public.notifications_photo_like_once_idx')::text as once`,
    )).rows[0];
    expect(left).toEqual({ tbl: null, summary: null, notify: null, once: null });
    expect((await undone.query(`select 1 from public.notifications where kind = $1`, [NOTICE_KINDS.like])).rows).toEqual([]);
    expect(await counts(undone)).toEqual(before);
  });

  it("puts the notice actor rule back as it was: no cascade", async () => {
    const rule = (await undone.query<{ d: string }>(
      `select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'notifications_actor_id_fkey'`,
    )).rows;
    expect(rule).toEqual([{ d: "FOREIGN KEY (actor_id) REFERENCES profiles(id)" }]);
  });
});
