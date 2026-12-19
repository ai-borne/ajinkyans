import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOTICE_KINDS, TAG_EMAIL_STATUS } from "./constants";
import {
  asMember,
  asService,
  block,
  candidatesSql,
  completeSql,
  blockTagEmailFunctions,
  blockTagEmailUp,
  emailsFor,
  numbers,
  openBlockTagWorld,
  people,
  resetTags,
  sentTodaySql,
  shots,
  tag,
  tagNotices,
  unblock,
} from "./block-tag-email-fixture";

// No tag email goes to a member who has blocked the tagger: not when the tag is written after the block, and not when
// the block lands between the tag and the send. The notice itself is still written; Phase 8's bell rule hides it.
let db: PGlite;

beforeAll(async () => {
  db = await openBlockTagWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(() => resetTags(db));

const gopal = "gopal@example.test";
const esha = "esha@example.test";

describe("a tag by someone the tagged member has blocked", () => {
  it("writes the notice with no email to send, and the email picker leaves the blocker out", async () => {
    await block(db, people.one, people.pest);
    await tag(db, people.pest, shots.clear, numbers.one);
    await tag(db, people.pest, shots.clear, numbers.two);
    expect(await tagNotices(db, shots.clear)).toEqual([
      { user_id: people.one, email_status: TAG_EMAIL_STATUS.skipped },
      { user_id: people.two, email_status: TAG_EMAIL_STATUS.pending },
    ]);
    expect(await emailsFor(db, people.pest, shots.clear)).toEqual([gopal]);
  });

  it("sends nothing when the block lands between the tag and the send", async () => {
    await tag(db, people.pest, shots.clear, numbers.one);
    await block(db, people.one, people.pest);
    expect(await emailsFor(db, people.pest, shots.clear)).toEqual([]);
  });

  it("applies to admins too: an admin who blocks a member gets no tag email from them", async () => {
    await block(db, people.admin, people.pest);
    await tag(db, people.pest, shots.clear, numbers.admin);
    expect(await emailsFor(db, people.pest, shots.clear)).toEqual([]);
  });

  it("cannot be turned back into a sent email by the tagger", async () => {
    await block(db, people.one, people.pest);
    await tag(db, people.pest, shots.clear, numbers.one);
    const note = (await db.query<{ id: string }>(`select id from public.notifications where kind = $1 and photo_id = $2`, [
      NOTICE_KINDS.tag,
      shots.clear,
    ])).rows[0]?.id;
    await asService(db, completeSql, [note, people.pest, TAG_EMAIL_STATUS.sent]);
    expect(await tagNotices(db, shots.clear)).toEqual([{ user_id: people.one, email_status: TAG_EMAIL_STATUS.skipped }]);
    expect((await asService<{ n: number }>(db, sentTodaySql, [people.pest])).rows[0]?.n).toBe(0);
  });

  it("stays hidden in the blocker's bell, as Phase 8 made it", async () => {
    await block(db, people.one, people.pest);
    await tag(db, people.pest, shots.clear, numbers.one);
    const seen = await asMember(db, people.one, `select 1 from public.notifications where kind = $1`, [NOTICE_KINDS.tag]);
    expect(seen.rows).toEqual([]);
  });
});

describe("only the server picks and records tag emails", () => {
  const memberCalls = [
    [candidatesSql, [shots.clear, people.pest]],
    [sentTodaySql, [people.pest]],
    [completeSql, [shots.clear, people.pest, TAG_EMAIL_STATUS.sent]],
  ] as const;

  it("refuses all three to a signed-in member, so no member sees who is emailed, or who has blocked them", async () => {
    await tag(db, people.pest, shots.clear, numbers.one);
    for (const [sql, params] of memberCalls) {
      await expect(asMember(db, people.pest, sql, [...params]), sql).rejects.toThrow(/permission denied/);
    }
  });

  it("refuses them to signed-out visitors", async () => {
    for (const [sql, params] of memberCalls) {
      await db.exec("begin; set local role anon");
      await expect(db.query(sql, [...params]), sql).rejects.toThrow(/permission denied/);
      await db.exec("rollback");
    }
  });

  it("has no version left that a member could call: the old ones without the tagger are gone", async () => {
    const left = await db.query<{ fn: string }>(
      `select p.oid::regprocedure::text as fn from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = any($1) and p.prorettype <> 'trigger'::regtype order by 1`,
      [["complete_tag_email", "tag_email_candidates", "tag_emails_sent_today"]],
    );
    expect(left.rows.map((row) => row.fn)).toEqual([
      "complete_tag_email(uuid,uuid,text)",
      "tag_email_candidates(uuid,uuid)",
      "tag_emails_sent_today(uuid)",
    ]);
  });

  it("keeps each tagger to their own notices: the server cannot record or list another tagger's", async () => {
    await tag(db, people.pest, shots.clear, numbers.one);
    expect(await emailsFor(db, people.two, shots.clear)).toEqual([]);
    const note = (await db.query<{ id: string }>(`select id from public.notifications where photo_id = $1`, [shots.clear])).rows[0]?.id;
    await asService(db, completeSql, [note, people.two, TAG_EMAIL_STATUS.sent]);
    expect(await tagNotices(db, shots.clear)).toEqual([{ user_id: people.one, email_status: TAG_EMAIL_STATUS.pending }]);
    await asService(db, completeSql, [note, people.pest, TAG_EMAIL_STATUS.sent]);
    expect((await asService<{ n: number }>(db, sentTodaySql, [people.pest])).rows[0]?.n).toBe(1);
    await expect(asService(db, completeSql, [note, people.pest, "bogus"])).rejects.toThrow(/invalid email status/);
  });
});

describe("everything else is as it was", () => {
  it("emails a member who has not blocked the tagger", async () => {
    await tag(db, people.pest, shots.clear, numbers.one);
    expect(await emailsFor(db, people.pest, shots.clear)).toEqual([esha]);
  });

  it("only the tagged member's own block counts: another member's block, or a block of someone else, changes nothing", async () => {
    await block(db, people.two, people.pest);
    await block(db, people.one, people.two);
    await tag(db, people.pest, shots.clear, numbers.one);
    expect(await emailsFor(db, people.pest, shots.clear)).toEqual([esha]);
  });

  it("is one-way: a tagger who has blocked the member they tag still lets the email go", async () => {
    await block(db, people.one, people.pest);
    await tag(db, people.one, shots.clear, numbers.pest);
    expect(await emailsFor(db, people.one, shots.clear)).toEqual(["ishan@example.test"]);
  });

  it("emails again for a new tag once the member unblocks", async () => {
    await block(db, people.one, people.pest);
    await unblock(db, people.one, people.pest);
    await tag(db, people.pest, shots.clear, numbers.one);
    expect(await emailsFor(db, people.pest, shots.clear)).toEqual([esha]);
  });

  it("leaves the notice seeded before the fix untouched", async () => {
    expect(await tagNotices(db, shots.pestShot)).toEqual([{ user_id: people.one, email_status: TAG_EMAIL_STATUS.pending }]);
  });
});

describe("the migration", () => {
  const shape = async (target: PGlite) =>
    (await target.query(
      `select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as returns,
              p.prosecdef, p.provolatile, p.proowner::regrole::text as owner, p.proacl::text as acl,
              array_to_string(p.proconfig, ',') as config, md5(p.prosrc) as body
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1) order by p.proname`,
      [[...blockTagEmailFunctions]],
    )).rows as Record<string, unknown>[];

  it("keeps the trigger function's grants; the other three run only for the service role; all definer, empty search_path", async () => {
    const before = await openBlockTagWorld({ migrated: false });
    try {
      const [was, now] = [await shape(before), await shape(db)];
      const pick = (rows: Record<string, unknown>[], name: string) => rows.find((row) => row.proname === name);
      expect(pick(now, "notify_photo_tag")?.acl).toEqual(pick(was, "notify_photo_tag")?.acl);
      for (const row of now) {
        expect(row, String(row.proname)).toMatchObject({ prosecdef: true, owner: "postgres", config: 'search_path=""' });
        if (row.proname !== "notify_photo_tag") expect(row.acl, String(row.proname)).toBe("{postgres=X/postgres,service_role=X/postgres}");
      }
      expect(now.map((row) => row.body)).not.toEqual(was.map((row) => row.body));
    } finally {
      await before.close();
    }
  });

  it("is safe to run twice", async () => {
    const was = await shape(db);
    await db.exec(blockTagEmailUp());
    expect(await shape(db)).toEqual(was);
  });
});
