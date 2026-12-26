import type { PGlite } from "@electric-sql/pglite";
import { MAX_TAGS_PER_PHOTO } from "./constants";
import { readSupabase } from "./definer-chain-fixture";
import { openCaptionRemovalWorld } from "./photo-caption-removal-fixture";
import { burst, people } from "./posts-fixture";

// Phase 15: the database holds a photograph to MAX_TAGS_PER_PHOTO tags, as the app does. The world is the database as it is live,
// with a photograph that has room for one more tag, one that is full, one from before the limit that has more, and one with none.
// `migrated` applies this phase.
export const tagLimitName = "20261226120000_photo_tag_limit";
export const tagLimitUp = () => readSupabase(`migrations/${tagLimitName}.sql`);
export const tagLimitDown = () => readSupabase(`rollbacks/${tagLimitName}.down.sql`);
export const tagLimitPre = () => readSupabase(`checks/${tagLimitName}.pre.sql`);
export const tagLimitPost = () => readSupabase(`checks/${tagLimitName}.post.sql`);

export const shot = { nearlyFull: burst[0]!, full: burst[1]!, over: burst[2]!, empty: burst[3]! };
export const OVER = MAX_TAGS_PER_PHOTO + 3;

/** School numbers nobody in this world has. */
export const numbers = (count: number, from = 4000) => Array.from({ length: count }, (_, n) => String(from + n));
export const tagSql = (photo: string, by: string, tags: string[], rest = "") =>
  `insert into public.photo_tags (photo_id, school_number, created_by)
   values ${tags.map((tag) => `('${photo}', '${tag}', '${by}')`).join(", ")} ${rest}`;

export const tagsOf = async (db: PGlite, photo: string) =>
  (await db.query<{ n: number }>(`select count(*)::int as n from public.photo_tags where photo_id = $1`, [photo])).rows[0]!.n;

export async function openTagLimitWorld(options: { migrated: boolean }) {
  const db = await openCaptionRemovalWorld({ migrated: true });
  await db.exec(tagSql(shot.nearlyFull, people.ravi, numbers(MAX_TAGS_PER_PHOTO - 1)));
  await db.exec(tagSql(shot.full, people.ravi, numbers(MAX_TAGS_PER_PHOTO)));
  await db.exec(tagSql(shot.over, people.ravi, numbers(OVER)));
  if (options.migrated) await db.exec(tagLimitUp());
  return db;
}
