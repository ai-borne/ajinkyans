import type { PGlite } from "@electric-sql/pglite";
import { removalUp } from "./archive-link-removal-fixture";
import { readSupabase } from "./definer-chain-fixture";
import { openMasterKeyWorld } from "./master-key-fixture";
import { callers, people, refusal, runAs, shots, type Caller } from "./one-call-fixture";
import { addLink, hashFor } from "./share-links-fixture";

// Phase 8b (20261224120000_posts.sql): one upload becomes one post. The world is the database as it is live (every migration
// before this one, Supabase's default grants) with the earlier worlds' members and photographs, and on top of them what the
// grouping has to tell apart: a burst by one member, photographs just outside it, another member's at the same moment, a
// removed one in the middle, and more at once than a post holds. `migrated` applies this phase.
export const postsName = "20261224120000_posts";
export const postsUp = () => readSupabase(`migrations/${postsName}.sql`);
export const postsDown = () => readSupabase(`rollbacks/${postsName}.down.sql`);
export const postsPre = () => readSupabase(`checks/${postsName}.pre.sql`);
export const postsPost = () => readSupabase(`checks/${postsName}.post.sql`);
/** Every function this phase adds, and the two it changes. */
export const postFunctions = ["feed_posts", "join_post", "photo_joins_post", "photo_leaves_post", "remove_post", "shared_posts"] as const;
export const changedFunctions = ["feed_photos", "held_photos"] as const;

export { callers, people, refusal, runAs, shots };
export type { Caller };

export const photoNo = (n: number) => `00000000-0000-4000-8000-0000000081${String(n).padStart(2, "0")}`;
export const keyNo = (n: number) => `00000000-0000-4000-8000-0000000082${String(n).padStart(2, "0")}`;
export const familyHash = hashFor(0x81);

/** The burst: five of Ravi's in ten minutes. The last is exactly ten minutes after the first. */
export const burst = [1, 2, 3, 4, 5].map(photoNo);
export const apart = { late: photoNo(6), otherWords: photoNo(7), byMira: photoNo(8), removed: photoNo(9) };
/** Twenty-two of Mira's at one moment: a full post and one of two. */
export const crowd = Array.from({ length: 22 }, (_, n) => photoNo(20 + n));

type Added = { id: string; by: string; at: string; note?: string | null; removed?: boolean; batch?: number; status?: string };
export async function addPhoto(db: PGlite, { id, by, at, note = "Sports day", removed = false, batch = 1998, status = "clear" }: Added) {
  await db.query(
    `insert into public.photos (id, uploader_id, display_key, master_key, batch_year, occasion, occasion_note, moderation_status, created_at, deleted_at, deleted_by)
     values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', $3, 'sports', $4, $5,
       $6::timestamptz, case when $7::boolean then '2024-09-01T00:00:00Z'::timestamptz end, case when $7::boolean then $2::uuid end)`,
    [id, by, batch, note, status, at, removed],
  );
}

async function seed(db: PGlite) {
  const minutes = ["00:00", "01:00", "03:30", "09:59", "10:00"];
  for (const [n, id] of burst.entries()) await addPhoto(db, { id, by: people.ravi, at: `2024-08-01T10:${minutes[n]}Z` });
  await addPhoto(db, { id: apart.late, by: people.ravi, at: "2024-08-01T10:10:01Z" });
  await addPhoto(db, { id: apart.otherWords, by: people.ravi, at: "2024-08-01T10:02:00Z", note: "The march past" });
  await addPhoto(db, { id: apart.byMira, by: people.mira, at: "2024-08-01T10:02:00Z" });
  await addPhoto(db, { id: apart.removed, by: people.ravi, at: "2024-08-01T10:02:00Z", removed: true });
  for (const id of crowd) await addPhoto(db, { id, by: people.mira, at: "2024-08-02T10:00:00Z", note: null, batch: 2004 });
  await addLink(db, { hash: familyHash, by: people.ravi, kind: "batch", batch: 1998 });
}

export async function openPostsWorld(options: { migrated: boolean }) {
  const db = await openMasterKeyWorld({ migrated: true });
  await db.exec(removalUp());
  await seed(db);
  if (options.migrated) await db.exec(postsUp());
  return db;
}

/** The photographs of every post, each post's in order, as the owner sees them. */
export const groupsOf = async (db: PGlite) =>
  (
    await db.query<{ members: string }>(
      `select string_agg(id::text, ',' order by position) as members from public.photos group by post_id order by 1`,
    )
  ).rows.map(({ members }) => members.split(","));
export const groupOf = async (db: PGlite, id: string) => (await groupsOf(db)).find((group) => group.includes(id));
export const postOf = async (db: PGlite, photoId: string) =>
  (await db.query<{ post_id: string }>(`select post_id from public.photos where id = $1`, [photoId])).rows[0]!.post_id;

export type SentPhoto = {
  id: string;
  capture_year: number | null;
  updated_at: string;
  moderation_status: string;
  tagged_usernames: string[];
  like_count: number;
  liked_by_me: boolean;
};
export type SentPost = {
  id: string;
  uploader_id: string;
  uploader_username: string;
  caption: string | null;
  batch_year: number | null;
  created_at: string;
  photo_count: number;
  held: boolean;
  tagged_usernames: string[];
  photos: SentPhoto[];
};
export const feedPosts = (db: PGlite, as: Caller, args = "", setup = "") => runAs<SentPost>(db, as, `select * from public.feed_posts(${args})`, setup);
export const sharedPosts = (db: PGlite, args = "", setup = "") =>
  runAs<SentPost>(db, "server", `select * from public.shared_posts('${familyHash}'${args ? `, ${args}` : ""})`, setup);

/** Acts as one member, and keeps what was done. For a story of several steps; the test starts and ends the transaction. */
export async function actAs<T extends Record<string, unknown>>(db: PGlite, as: Caller, sql: string): Promise<T[]> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [as === "visitor" ? "" : callers[as]]);
  await db.exec(`set local role ${as === "visitor" ? "anon" : "authenticated"}`);
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("reset role").catch(() => undefined);
  }
}
/** Runs a story in a transaction that is always rolled back. */
export async function story(db: PGlite, tell: () => Promise<void>) {
  await db.exec("begin");
  try {
    await tell();
  } finally {
    await db.exec("rollback");
  }
}
export const codeOf = (run: Promise<unknown>) => run.then(() => "ran", (error: { code?: string }) => String(error.code));

export const joinSql = (key: string, details = "p_caption := 'Trek to the fort', p_batch_year := 1998, p_occasion := 'trek'") =>
  `select public.join_post('${key}'${details ? `, ${details}` : ""}) as id`;
/** The row the upload route saves for one photograph of a post, under the names the app gives its files. */
export const uploadSql = (id: string, by: string, post: string | null, position = 0) =>
  `insert into public.photos (id, uploader_id, display_key, master_key, upload_key, post_id, position, batch_year, moderation_status)
   values ('${id}', '${by}', 'photos/${id}/display.webp', 'photos/${id}/master.jpg', gen_random_uuid(), ${post ? `'${post}'` : "null"}, ${position}, 2004, 'pending')`;
