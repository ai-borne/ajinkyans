import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { people } from "./posts-fixture";
import { asServer, openTagWorld, PHOTO, tagSql } from "./remove-tags-fixture";

// Phase 21c: what a member may do in a day, and names that are told apart. The world is the database as it is live, with every migration
// before these two. `migrated` applies the first one, `closed` both.
export const LIMITS = "20270105120000_daily_limits";
export const CLOSE = "20270106120000_close_old_tag_emails";
const files = (name: string) => ({
  up: readSupabase(`migrations/${name}.sql`),
  down: readSupabase(`rollbacks/${name}.down.sql`),
  pre: readSupabase(`checks/${name}.pre.sql`),
  post: readSupabase(`checks/${name}.post.sql`),
});
export const limits = files(LIMITS);
export const close = files(CLOSE);
/** The functions the second one takes away. */
export const retiredWithTagEmails = ["tag_email_candidates", "tag_emails_sent_today", "complete_tag_email"] as const;

export async function openLimitWorld(step: "before" | "migrated" | "closed") {
  const db = await openTagWorld({ migrated: true });
  if (step !== "before") await db.exec(limits.up);
  if (step === "closed") await db.exec(close.up);
  return db;
}

// A crowd of confirmed members, numbered from 1, for limits that need many of them.
const CROWD_NUMBERS_FROM = 6000;
export const crowdNo = (n: number) => `00000000-0000-4000-8000-00000021c0${String(n).padStart(2, "0")}`;
export const numberNo = (n: number) => String(CROWD_NUMBERS_FROM + n);
export const crowdSql = (count: number) => `
  insert into auth.users (id, email) select ('00000000-0000-4000-8000-00000021c0' || lpad(n::text, 2, '0'))::uuid, 'crowd' || n || '@example.test' from generate_series(1, ${count}) n;
  insert into public.profiles (id, username, school_number, joining_year, passout_year, status)
  select ('00000000-0000-4000-8000-00000021c0' || lpad(n::text, 2, '0'))::uuid, 'Crowd ' || n, (${CROWD_NUMBERS_FROM} + n)::text, 1995, 2002, 'vouched' from generate_series(1, ${count}) n;`;

const tagId = (photo: string, number: string) => `00000000-0000-4000-8000-${photo.slice(-4)}0000${number.padStart(4, "0")}`;
/** Tags as they stand once saved, by the owner, with their notices. */
export const tagged = (by: string, numbers: string[], photo = PHOTO) => numbers.map((number) => tagSql(tagId(photo, number), number, by, photo)).join("\n");

export type Claimed = { notification_id: string; to_email: string; tagger_name: string };
export const claimSql = (photo = PHOTO) => `select * from public.claim_tag_emails('${photo}')`;
/** What the server is told to send for one photograph. */
export const claim = (db: PGlite, photo = PHOTO) => asServer<Claimed>(db, claimSql(photo));
export const claimAll = async (db: PGlite, photos: readonly string[]) => {
  const sent: Claimed[] = [];
  for (const photo of photos) sent.push(...(await claim(db, photo)));
  return sent;
};
export const nextDay = "update public.daily_counts set day = day - 1;";
export const choiceOf = (member: string, tagEmail: boolean) =>
  `insert into public.notification_choices (member_id, tag_email) values ('${member}', ${tagEmail}) on conflict (member_id) do update set tag_email = excluded.tag_email;`;
export { people };
