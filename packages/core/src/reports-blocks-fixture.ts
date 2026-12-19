import type { PGlite } from "@electric-sql/pglite";
import { asMember, idsOf } from "./former-captain-fixture";
import { NOTICE_KINDS } from "./constants";
import { openChainDb, readSupabase } from "./definer-chain-fixture";

// Phase 8: a database built from the real migrations up to (not including) the one that adds reports and blocks, seeded
// with two admins, an uploader, four vouched members, a pending member and a member who will leave; clear, held and
// removed photographs; a tag notice and a like notice from the member who will be blocked. `migrated` applies Phase 8.
export const reportsBlocksName = "20261219180000_reports_and_blocks";
export const reportsBlocksUp = () => readSupabase(`migrations/${reportsBlocksName}.sql`);
export const reportsBlocksDown = () => readSupabase(`rollbacks/${reportsBlocksName}.down.sql`);
export const reportsPre = () => readSupabase(`checks/${reportsBlocksName}.pre.sql`);
export const reportsPost = () => readSupabase(`checks/${reportsBlocksName}.post.sql`);

const id = (n: number) => `00000000-0000-4000-8000-0000000008${String(n).padStart(2, "0")}`;
export const people = {
  admin: id(1),
  admin2: id(2),
  uploader: id(3),
  one: id(4),
  two: id(5),
  three: id(6),
  pest: id(7),
  pending: id(8),
};
export const shots = { clear: id(21), second: id(22), pestShot: id(23), held: id(24), removed: id(25), oneShot: id(26) };

const users = [
  [people.admin, "Admin", "4001", 1980, "vouched", "admin"],
  [people.admin2, "Bina", "4002", 1985, "vouched", "admin"],
  [people.uploader, "Chitra", "4003", 1998, "vouched", "alumnus"],
  [people.one, "Esha", "4004", 2004, "vouched", "alumnus"],
  [people.two, "Gopal", "4005", 2010, "vouched", "alumnus"],
  [people.three, "Hari", "4006", 2001, "vouched", "alumnus"],
  [people.pest, "Ishan", "4007", 2003, "vouched", "alumnus"],
  [people.pending, "Farid", "4008", 2012, "pending", "alumnus"],
] as const;

const photos = [
  [shots.clear, people.uploader, "clear", false, "2024-01-01T00:00:00Z"],
  [shots.second, people.uploader, "clear", false, "2024-01-02T00:00:00Z"],
  [shots.pestShot, people.pest, "clear", false, "2024-01-03T00:00:00Z"],
  [shots.held, people.uploader, "quarantined", false, "2024-01-04T00:00:00Z"],
  [shots.removed, people.uploader, "clear", true, "2024-01-05T00:00:00Z"],
  [shots.oneShot, people.one, "clear", false, "2024-01-06T00:00:00Z"],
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
  for (const [photo, uploader, status, removed, posted] of photos) {
    await db.query(
      `insert into public.photos (id, uploader_id, display_key, master_key, moderation_status, created_at, deleted_at, deleted_by)
       values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', $3,
         $5::timestamptz, case when $4::boolean then '2024-02-01T00:00:00Z'::timestamptz end,
         case when $4::boolean then $2::uuid end)`,
      [photo, uploader, status, removed, posted],
    );
  }
  await db.exec(`update public.app_flags set enabled = true where key = 'vouching'`);
  // The member who will be blocked tags Esha (a tag notice for her) and likes her photograph (a like notice for her).
  await asMember(db, people.pest, `insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '4004', $2)`, [
    shots.pestShot,
    people.pest,
  ]);
  await asMember(db, people.pest, `insert into public.photo_likes (photo_id) values ($1)`, [shots.oneShot]);
}

export async function openReportsWorld(options: { migrated: boolean }) {
  const db = await openChainDb({ before: reportsBlocksName });
  await seed(db);
  if (options.migrated) await db.exec(reportsBlocksUp());
  return db;
}

// The statements supabase-js sends: the database fills in the reporter and the blocker from the session.
export const reportSql = `insert into public.photo_reports (photo_id, reason, note) values ($1, $2, $3)`;
export const blockSql = `insert into public.member_blocks (blocked_id) values ($1) on conflict (blocker_id, blocked_id) do nothing`;
export const unblockSql = `delete from public.member_blocks where blocked_id = $1`;

export const report = (db: PGlite, who: string, photo: string, reason = "offensive", note: string | null = null) =>
  asMember(db, who, reportSql, [photo, reason, note]);
export const block = (db: PGlite, who: string, whom: string) => asMember(db, who, blockSql, [whom]);
export const unblock = (db: PGlite, who: string, whom: string) => asMember(db, who, unblockSql, [whom]);
export const resolve = (db: PGlite, who: string, photo: string, remove: boolean) =>
  asMember<{ n: number }>(db, who, `select public.resolve_photo_report($1, $2) as n`, [photo, remove]);

// What the rules hide, read as the owner.
export const statusOf = async (db: PGlite, photo: string) =>
  (await db.query<{ s: string; removed: boolean }>(
    `select moderation_status::text as s, deleted_at is not null as removed from public.photos where id = $1`,
    [photo],
  )).rows[0];
export const openReports = async (db: PGlite, photo: string) =>
  (await db.query<{ n: number }>(`select count(*)::int as n from public.photo_reports where photo_id = $1 and resolved_at is null`, [
    photo,
  ])).rows[0]?.n;
export const reportNotices = async (db: PGlite) =>
  (await db.query<{ user_id: string; kind: string; photo_id: string; actor_id: string | null }>(
    `select user_id, kind, photo_id, actor_id from public.notifications where kind in ($1, $2)
     order by kind, user_id, created_at`,
    [NOTICE_KINDS.report, NOTICE_KINDS.reportHold],
  )).rows;

// A fresh start for each test: no reports, holds, blocks or report notices, and the seeded photographs as they were.
export const resetReports = (db: PGlite) =>
  db.exec(`
    delete from public.photo_reports; delete from public.photo_report_holds; delete from public.member_blocks;
    delete from public.notifications where kind in ('${NOTICE_KINDS.report}', '${NOTICE_KINDS.reportHold}');
    update public.photos set moderation_status = 'clear', deleted_at = null, deleted_by = null
      where id in ('${shots.clear}', '${shots.second}', '${shots.pestShot}', '${shots.oneShot}');
  `);

export { asMember, idsOf };
