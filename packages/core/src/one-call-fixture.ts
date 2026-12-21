import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { openTidyWorld } from "./privilege-tidy-fixture";
import { callers, extra, people, shots } from "./account-deletion-fixture";
import { refusal, runAs, type Caller } from "./public-counts-fixture";

// The speed fix 2 migration (20261222120000_one_call_per_screen.sql): each screen's data in one database call. The world
// is the database as it is live (every migration through the privilege tidy-up, Supabase's default grants) with the
// members and photographs of the earlier worlds: an admin, Ravi (uploads, one held and one removed), Mira, Lata, Farid
// (pending), Kiran (a former batch captain) and Neha (pending), plus a newcomer with no profile. On top of that, the sizes
// of two photographs, and notices for Mira. `migrated` applies this migration.
export const oneCallName = "20261222120000_one_call_per_screen";
export const oneCallUp = () => readSupabase(`migrations/${oneCallName}.sql`);
export const oneCallDown = () => readSupabase(`rollbacks/${oneCallName}.down.sql`);
export const oneCallPre = () => readSupabase(`checks/${oneCallName}.pre.sql`);
export const oneCallPost = () => readSupabase(`checks/${oneCallName}.post.sql`);

export { callers, extra, people, shots, refusal, runAs };
export type { Caller };

const note = (n: number) => `00000000-0000-4000-8000-0000000022${String(n).padStart(2, "0")}`;
export const notices = {
  likeOld: note(1),
  likeNew: note(2),
  likeRead: note(3),
  tag: note(4),
  likeOfRemoved: note(5),
  likeOfHeld: note(6),
  plain: note(7),
};

async function seed(db: PGlite) {
  // The likes the earlier worlds made have already written their own notices; start from none so these are the only ones.
  await db.exec(`delete from public.notifications`);
  await db.query(`update public.photos set width = 4000, height = 3000 where id = $1`, [shots.raviNew]);
  await db.query(`update public.photos set width = 1200, height = 1800 where id = $1`, [shots.miraIn2004]);
  const rows: [string, string, string | null, string | null, boolean, string][] = [
    [notices.likeOld, "photo_like", shots.miraIn1998, people.ravi, false, "2024-08-01T00:00:00Z"],
    [notices.likeNew, "photo_like", shots.miraIn2004, people.leaver, false, "2024-08-03T00:00:00Z"],
    [notices.likeRead, "photo_like", shots.miraIn2004, people.ravi, true, "2024-08-02T00:00:00Z"],
    [notices.tag, "photo_tag", shots.raviNew, people.ravi, false, "2024-08-04T00:00:00Z"],
    [notices.likeOfRemoved, "photo_like", shots.raviRemoved, people.leaver, false, "2024-08-05T00:00:00Z"],
    [notices.likeOfHeld, "photo_like", shots.raviHeld, people.leaver, false, "2024-08-06T00:00:00Z"],
    [notices.plain, "photo_tag", null, null, false, "2024-08-07T00:00:00Z"],
  ];
  for (const [id, kind, photo, actor, read, at] of rows) {
    await db.query(
      `insert into public.notifications (id, user_id, kind, photo_id, actor_id, read_at, created_at)
       values ($1, $2, $3, $4, $5, case when $6::boolean then '2024-08-09T00:00:00Z'::timestamptz end, $7::timestamptz)`,
      [id, people.mira, kind, photo, actor, read, at],
    );
  }
  // One notice for somebody else, which Mira must never be given.
  await db.query(`insert into public.notifications (user_id, kind, photo_id, actor_id) values ($1, 'photo_like', $2, $3)`, [
    people.ravi,
    shots.raviNew,
    people.mira,
  ]);
}

export async function openOneCallWorld(options: { migrated: boolean }) {
  const db = await openTidyWorld({ migrated: true });
  await seed(db);
  if (options.migrated) await db.exec(oneCallUp());
  return db;
}

type Setup = { setup?: string };
const rowsAs = <T extends Record<string, unknown>>(db: PGlite, as: Caller, sql: string, { setup }: Setup = {}) =>
  runAs<T>(db, as, sql, setup ?? "");

export const feedRows = <T extends Record<string, unknown> = Record<string, unknown>>(
  db: PGlite,
  as: Caller,
  args = "",
  setup?: string,
) => rowsAs<T>(db, as, `select * from public.feed_photos(${args})`, { setup });
export const feedIds = async (db: PGlite, as: Caller, args = "", setup?: string) =>
  (await feedRows<{ id: string }>(db, as, args, setup)).map((row) => row.id);

// Ravi blocks Mira, as setup run as the owner before a call.
export const raviBlocksMira = `insert into public.member_blocks (blocker_id, blocked_id) values ('${people.ravi}', '${people.mira}');`;
export const miraBlocksRavi = `insert into public.member_blocks (blocker_id, blocked_id) values ('${people.mira}', '${people.ravi}');`;

export type FeedRow = {
  id: string;
  uploader_id: string;
  uploader_username: string;
  tagged_usernames: string[];
  created_at: string;
  updated_at: string;
  width: number | null;
  height: number | null;
  moderation_status: string;
  like_count: number;
  liked_by_me: boolean;
};
