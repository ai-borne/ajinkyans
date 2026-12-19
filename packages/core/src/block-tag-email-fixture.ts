import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { NOTICE_KINDS } from "./constants";
import { asMember, block, openReportsWorld, people, shots, unblock } from "./reports-blocks-fixture";

// Between Phases 8 and 9: no tag email goes to a member who has blocked the tagger, and only the server picks and records
// tag emails, so no member can learn from the list who has blocked them. The world is Phase 8's (members, photographs, a
// tag notice from the member who will be blocked), with Phase 8 applied; `migrated` adds this fix on top.
export const blockTagEmailName = "20261219200000_block_tag_email";
export const blockTagEmailUp = () => readSupabase(`migrations/${blockTagEmailName}.sql`);
export const blockTagEmailDown = () => readSupabase(`rollbacks/${blockTagEmailName}.down.sql`);
export const blockTagEmailPre = () => readSupabase(`checks/${blockTagEmailName}.pre.sql`);
export const blockTagEmailPost = () => readSupabase(`checks/${blockTagEmailName}.post.sql`);
// The functions it rewrites, and the migration whose bodies the rollback puts back.
export const blockTagEmailFunctions = ["complete_tag_email", "notify_photo_tag", "tag_email_candidates", "tag_emails_sent_today"] as const;
export const hardenedSource = "migrations/20261218230000_harden_definer_search_path.sql";

// School numbers from the Phase 8 world, by member.
export const numbers = { admin: "4001", one: "4004", two: "4005", pest: "4007" } as const;

export async function openBlockTagWorld(options: { migrated: boolean }) {
  const db = await openReportsWorld({ migrated: true });
  if (options.migrated) await db.exec(blockTagEmailUp());
  return db;
}

// What the tag route does: insert the tags as the tagger, then ask which emails to send.
export const tag = (db: PGlite, who: string, photo: string, schoolNumber: string) =>
  asMember(db, who, `insert into public.photo_tags (photo_id, school_number, created_by) values ($1, $2, $3)`, [
    photo,
    schoolNumber,
    who,
  ]);
// The tag route's server-only client: the service role, naming the tagger it checked from the session.
export async function asService<T extends Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.exec("set local role service_role");
    const result = await db.query<T>(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}
export const candidatesSql = `select to_email from public.tag_email_candidates($1, $2) order by to_email`;
export const sentTodaySql = `select public.tag_emails_sent_today($1) as n`;
export const completeSql = `select public.complete_tag_email($1, $2, $3)`;
export const emailsFor = async (db: PGlite, tagger: string, photo: string) =>
  (await asService<{ to_email: string }>(db, candidatesSql, [photo, tagger])).rows.map((row) => row.to_email);
// Each tag notice on a photograph, read as the owner: who it is for and whether an email may still go.
export const tagNotices = async (db: PGlite, photo: string) =>
  (await db.query<{ user_id: string; email_status: string | null }>(
    `select user_id, email_status from public.notifications where kind = $1 and photo_id = $2 order by user_id`,
    [NOTICE_KINDS.tag, photo],
  )).rows;

// A fresh start: no blocks, and no tags or tag notices but the one the world was seeded with.
export const resetTags = (db: PGlite) =>
  db.exec(`
    delete from public.member_blocks;
    delete from public.photo_tags where photo_id <> '${shots.pestShot}';
    delete from public.notifications where kind = '${NOTICE_KINDS.tag}' and photo_id <> '${shots.pestShot}';
  `);

export { asMember, block, people, shots, unblock };
