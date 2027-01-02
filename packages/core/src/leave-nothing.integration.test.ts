import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openLeavingWorld } from "./leaving-fixture";
import { readSupabase } from "./definer-chain-fixture";
import { failingAfter, openWorld } from "./phase-19b-fixture";
import { people, photoNo, story, uploadSql } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// A member who deletes their account is gone from every table: not only from their own rows, but from other members' photographs, from
// the vouches they gave and from the record of what admins did. The search below looks at every column there is, so a table added
// later is searched too.
const NAME = "20270102130000_leave_nothing";
const [up, down, pre, post] = [`migrations/${NAME}.sql`, `rollbacks/${NAME}.down.sql`, `checks/${NAME}.pre.sql`, `checks/${NAME}.post.sql`].map(readSupabase) as [string, string, string, string];
const HASH = "c".repeat(64);
const EMAIL = "mira@example.test";
const NUMBER = "5003";
const [HERS, RAVIS] = [photoNo(90), photoNo(91)];
const SESSION = "00000000-0000-4000-8000-0000000005e5";
let before: PGlite;
let after: PGlite;
// With every migration since, too: this is the one an account is deleted in.
let now: PGlite;

beforeAll(async () => {
  [before, after, now] = await Promise.all([openWorld("close", { migrated: true }), openWorld("close", { migrated: true }), openLeavingWorld("closed")]);
  await after.exec(up);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after, now].map((db) => db?.close()));
});

/** Mira does everything a member and an admin can, and others do everything they can to her. */
const everything = `
  select set_config('ajinkyans.privileged', '1', true);
  update auth.users set email = '${EMAIL}' where id = '${people.mira}';
  delete from auth.identities where user_id = '${people.mira}';
  insert into public.sign_in_links (member_id, provider) values ('${people.mira}', 'google');
  insert into auth.identities (provider_id, user_id, identity_data, provider) values ('google-mira', '${people.mira}', '{"email": "${EMAIL}"}', 'google');
  insert into public.sign_in_links (member_id, provider) values ('${people.mira}', 'apple');
  insert into auth.identities (provider_id, user_id, identity_data, provider) values ('apple-mira', '${people.mira}', '{"email": "${EMAIL}"}', 'apple');
  insert into auth.sessions (id, user_id) values ('${SESSION}', '${people.mira}');
  update public.profiles set role = 'admin' where id = '${people.mira}';
  ${uploadSql(HERS, people.mira, null)};
  ${uploadSql(RAVIS, people.ravi, null)};
  update public.photos set moderation_status = 'clear' where id in ('${HERS}', '${RAVIS}');
  insert into public.photo_tags (photo_id, school_number, created_by) values ('${RAVIS}', '${NUMBER}', '${people.ravi}'), ('${RAVIS}', '5002', '${people.mira}');
  insert into public.photo_likes (photo_id, profile_id) values ('${RAVIS}', '${people.mira}'), ('${HERS}', '${people.ravi}');
  insert into public.photo_reports (photo_id, reporter_id, reason) values ('${RAVIS}', '${people.mira}', 'other');
  insert into public.photo_reports (photo_id, reporter_id, reason, resolved_at, resolved_by, resolution) values ('${RAVIS}', '${people.leaver}', 'other', now(), '${people.mira}', 'keep');
  insert into public.member_blocks (blocker_id, blocked_id) values ('${people.mira}', '${people.leaver}'), ('${people.leaver}', '${people.mira}');
  insert into public.share_links (token_hash, created_by, kind, batch_year, expires_at) values ('${"ab".repeat(32)}', '${people.mira}', 'batch', 2004, now() + interval '1 day');
  insert into public.sign_in_links (member_id, provider) values ('${people.mira}', 'apple') on conflict do nothing;
  insert into public.upload_claims (member_id, upload_key) values ('${people.mira}', gen_random_uuid());
  delete from public.vouches where subject_id = '${people.ravi}';
  insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values ('${people.ravi}', '${people.mira}', '5002', '${HASH}');
  insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values ('${people.mira}', '${people.admin}', '${NUMBER}', repeat('d', 64));
  insert into public.admin_actions (action, done_by, admin_id, item_id, member_id) values ('photo_removed', 'admin', '${people.mira}', '${RAVIS}', '${people.ravi}');
  insert into public.reading_pace (member_id, hour, pages) values ('${people.mira}', now(), 1);
  insert into public.tags_taken_off (photo_id, member_id) values ('${photoNo(1)}', '${people.mira}');
  insert into public.tag_pace (member_id, hour, removed) values ('${people.mira}', now(), 1) on conflict (member_id) do update set removed = 1;
  insert into public.daily_counts (member_id, what, day, used) values ('${people.mira}', 'vouch', current_date, 1);
  insert into public.leaving_members (member_id) values ('${people.mira}');
  insert into public.notification_choices (member_id, tag_email) values ('${people.mira}', false);
  update public.photos set deleted_at = now(), deleted_by = '${people.mira}' where id = '${RAVIS}';
  update public.posts set deleted_at = now(), deleted_by = '${people.mira}' where uploader_id = '${people.ravi}';
`;

/** Every table and column in which one of these is written, wherever in a value it stands. */
async function writtenIn(db: PGlite, words: string[]): Promise<string[]> {
  const { rows: columns } = await db.query<{ place: string; tab: string; col: string }>(
    `select c.table_name || '.' || c.column_name as place, quote_ident(c.table_schema) || '.' || quote_ident(c.table_name) as tab, quote_ident(c.column_name) as col
     from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
     where c.table_schema in ('public', 'auth') and t.table_type = 'BASE TABLE'`,
  );
  const found = new Set<string>();
  for (const { place, tab, col } of columns) {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from ${tab} where ${col}::text ~ $1`, [words.join("|")]);
    if (rows[0]!.n > 0) found.add(place);
  }
  return [...found].sort();
}
const HER_WORDS = [people.mira, EMAIL, `^${NUMBER}$`, HASH, HERS, SESSION, "apple-mira", "google-mira"];

describe("deleting an account", () => {
  it("leaves the member in no column of any table: photographs, posts, tags, likes, notices, email address, family links, sign-ins and records", async () => {
    await story(now, async () => {
      await now.exec(everything);
      const places = await writtenIn(now, HER_WORDS);
      // Everything that can name a member does so now, so finding nothing afterwards means something.
      const { rows } = await now.query<{ place: string }>(
        `select distinct conrelid::regclass::text || '.' || a.attname as place from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
         where contype = 'f' and confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)`,
      );
      expect(places).toEqual(expect.arrayContaining(rows.map(({ place }) => place.replace("auth.", ""))));
      expect(places).toEqual(expect.arrayContaining(["photo_tags.school_number", "vouches.ip_hash", "users.email", "identities.identity_data"]));

      await now.query("delete from auth.users where id = $1", [people.mira]);
      expect(await writtenIn(now, HER_WORDS.filter((word) => word !== HERS))).toEqual([]);
      // The record of what admins did keeps the bare number of a photograph, which leads to nothing once the photograph is gone.
      expect(await writtenIn(now, [HERS])).toEqual(["admin_actions.item_id"]);
    });
  });

  it("keeps what is other members' own: the photograph she was tagged in, its other tag, and the place of the member she vouched for", async () => {
    await story(now, async () => {
      await now.exec(everything);
      await now.query("delete from auth.users where id = $1", [people.mira]);
      const one = async (sql: string) => (await now.query(sql)).rows;
      expect(await one(`select school_number, created_by from public.photo_tags where photo_id = '${RAVIS}'`)).toEqual([{ school_number: "5002", created_by: null }]);
      expect(await one(`select v.vouched_by, v.ip_hash, p.status from public.vouches v join public.profiles p on p.id = v.subject_id where p.id = '${people.ravi}'`)).toEqual([
        { vouched_by: null, ip_hash: null, status: "vouched" },
      ]);
    });
  });
});

describe("the change and its checks", () => {
  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [pre, post]) onlyReads(sql);
    const [first, last] = [await runChecks(before, pre), await runChecks(after, post)];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([2, 4]);
    expect(keep(last)).toEqual(keep(first));
    expect(keep(last)).toHaveLength(2);
    expect(failing(await runChecks(after, pre))).toEqual([1]);
    expect(await failingAfter(after, pre, down)).toEqual([]);
    expect(failing(await runChecks(before, post))).toEqual([1, 2, 3, 4]);
  });

  it("is safe to run twice, and so is the undo", async () => {
    await story(after, async () => {
      for (const sql of [up, down, down, up]) await after.exec(sql);
      expect(failing(await runChecks(after, post))).toEqual([]);
    });
  });

  it.each([
    [up.replace("delete from public.photo_tags", "select 1 from public.photo_tags"), [1]],
    ["alter function public.forget_member() security invoker", [1]],
    ["grant execute on function public.forget_member() to authenticated", [2]],
    ["alter table public.profiles disable trigger profiles_forget_member", [3]],
    ["alter table public.vouches drop constraint vouches_hash_with_voucher", [4]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post, change)).toEqual(rows);
  });
});
