import type { PGlite } from "@electric-sql/pglite";
import { asMember, idsOf } from "./former-captain-fixture";
import { NOTICE_KINDS } from "./constants";
import { openChainDb, readSupabase } from "./definer-chain-fixture";

// Phase 6: a database built from the real migrations up to (not including) the one that adds likes, seeded with an
// admin, an uploader, two vouched members, a pending member and a member who will leave; clear, held and removed
// photographs; and one tag with its notice, so a test can see like notices sit beside tag notices without touching them.
// `migrated` applies the likes migration on top.
export const photoLikesName = "20261219160000_photo_likes";
export const photoLikesUp = () => readSupabase(`migrations/${photoLikesName}.sql`);
export const photoLikesDown = () => readSupabase(`rollbacks/${photoLikesName}.down.sql`);
export const likesPre = () => readSupabase(`checks/${photoLikesName}.pre.sql`);
export const likesPost = () => readSupabase(`checks/${photoLikesName}.post.sql`);

const id = (n: number) => `00000000-0000-4000-8000-0000000006${String(n).padStart(2, "0")}`;
export const people = { admin: id(1), uploader: id(2), member: id(3), other: id(4), pending: id(5), leaver: id(6) };
export const shots = { clear: id(21), memberClear: id(22), held: id(23), removed: id(24), spare: id(25) };

const users = [
  [people.admin, "Admin", "3001", 1980, "vouched", "admin"],
  [people.uploader, "Chitra", "3002", 1998, "vouched", "alumnus"],
  [people.member, "Esha", "3003", 2004, "vouched", "alumnus"],
  [people.other, "Gopal", "3004", 2010, "vouched", "alumnus"],
  [people.pending, "Farid", "3005", 2012, "pending", "alumnus"],
  [people.leaver, "Hari", "3006", 2001, "vouched", "alumnus"],
] as const;

const photos = [
  [shots.clear, people.uploader, "clear", false],
  [shots.memberClear, people.member, "clear", false],
  [shots.held, people.uploader, "quarantined", false],
  [shots.removed, people.uploader, "clear", true],
  [shots.spare, people.uploader, "clear", false],
] as const;

async function seed(db: PGlite) {
  for (const [who, name, number, passout, status, role] of users) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [who, `${name.toLowerCase()}@example.test`]);
    await db.query(
      `insert into public.profiles (id, username, school_number, joining_year, passout_year, status, role)
       values ($1, $2, $3, $4::int - 7, $4::int, $5, $6)`,
      [who, name, number, passout, status, role],
    );
  }
  for (const [photo, uploader, status, removed] of photos) {
    await db.query(
      `insert into public.photos (id, uploader_id, display_key, master_key, moderation_status, created_at, deleted_at, deleted_by)
       values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', $3,
         '2024-01-01T00:00:00Z', case when $4::boolean then '2024-02-01T00:00:00Z'::timestamptz end,
         case when $4::boolean then $2::uuid end)`,
      [photo, uploader, status, removed],
    );
  }
  await db.query(`insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '3003', $2)`, [
    shots.clear,
    people.uploader,
  ]);
  await db.exec(`update public.app_flags set enabled = true where key = 'vouching'`);
}

export async function openLikesWorld(options: { migrated: boolean }) {
  const db = await openChainDb({ before: photoLikesName });
  await seed(db);
  if (options.migrated) await db.exec(photoLikesUp());
  return db;
}

// The statement supabase-js sends for likePhoto: only the photograph's id; the database fills in who is liking.
export const likeSql = `insert into public.photo_likes (photo_id) values ($1) on conflict (photo_id, profile_id) do nothing`;
export const unlikeSql = `delete from public.photo_likes where photo_id = $1`;

export const like = (db: PGlite, who: string, photo: string) => asMember(db, who, likeSql, [photo]);
export const unlike = (db: PGlite, who: string, photo: string) => asMember(db, who, unlikeSql, [photo]);

export type Summary = { photo_id: string; like_count: number; liked_by_me: boolean };
export const summary = async (db: PGlite, who: string, photos: string[]) =>
  (
    await asMember<Summary>(db, who, `select * from public.photo_like_summary($1::uuid[]) order by photo_id`, [photos])
  ).rows;

// Every like and every like notice in the database, read as the owner, so a test sees what the rules hide.
export const allLikes = async (db: PGlite) =>
  (await db.query<{ photo_id: string; profile_id: string }>(
    `select photo_id, profile_id from public.photo_likes order by photo_id, profile_id`,
  )).rows;
export const likeNotices = async (db: PGlite) =>
  (await db.query<{ user_id: string; actor_id: string; photo_id: string; email_status: string | null; school_number: string | null }>(
    `select user_id, actor_id, photo_id, email_status, school_number from public.notifications
     where kind = $1 order by user_id, actor_id, photo_id`,
    [NOTICE_KINDS.like],
  )).rows;

export { asMember, idsOf };
