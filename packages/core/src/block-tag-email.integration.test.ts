import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOTICE_KINDS, TAG_EMAIL_STATUS } from "./constants";
import {
  asMember,
  block,
  blockTagEmailFunctions,
  blockTagEmailUp,
  emailsFor,
  numbers,
  openBlockTagWorld,
  people,
  resetTags,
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
    await asMember(db, people.pest, `select public.complete_tag_email($1, $2)`, [note, TAG_EMAIL_STATUS.sent]);
    expect(await tagNotices(db, shots.clear)).toEqual([{ user_id: people.one, email_status: TAG_EMAIL_STATUS.skipped }]);
    expect((await asMember<{ n: number }>(db, people.pest, `select public.tag_emails_sent_today() as n`)).rows[0]?.n).toBe(0);
  });

  it("stays hidden in the blocker's bell, as Phase 8 made it", async () => {
    await block(db, people.one, people.pest);
    await tag(db, people.pest, shots.clear, numbers.one);
    const seen = await asMember(db, people.one, `select 1 from public.notifications where kind = $1`, [NOTICE_KINDS.tag]);
    expect(seen.rows).toEqual([]);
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

  it("keeps each function's arguments, security mode, owner, grants and empty search_path", async () => {
    const before = await openBlockTagWorld({ migrated: false });
    try {
      const strip = (rows: Record<string, unknown>[]) => rows.map(({ body: _body, ...rest }) => rest);
      const [was, now] = [await shape(before), await shape(db)];
      expect(strip(now)).toEqual(strip(was));
      expect(now.map((row) => row.config)).toEqual(['search_path=""', 'search_path=""']);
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
