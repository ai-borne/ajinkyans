import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { burst, openPostsWorld, postOf } from "./posts-fixture";

// The end of Phase 8b: a caption is its post's alone, so the photograph's old column goes, and so does the family link's old
// list, which nothing calls since posts. The world is the posts world as it is live, with one post added the new way: its caption
// is on the post, and its photograph's old column is empty. `migrated` applies the removal.
export const captionRemovalName = "20261224200000_remove_photo_captions";
export const captionRemovalUp = () => readSupabase(`migrations/${captionRemovalName}.sql`);
export const captionRemovalDown = () => readSupabase(`rollbacks/${captionRemovalName}.down.sql`);
export const captionRemovalPre = () => readSupabase(`checks/${captionRemovalName}.pre.sql`);
export const captionRemovalPost = () => readSupabase(`checks/${captionRemovalName}.post.sql`);

/** The function this drops, so older guards over the full chain stop expecting it. */
export const retiredWithCaptions = ["shared_photos"] as const;

/** A photograph saved by the app as it is now: the words are on its post only. */
export const savedTheNewWay = burst[1]!;
/** Words left only on a photograph, which the removal must never lose. */
export const strandWords = async (db: PGlite) =>
  db.query(`update public.posts set caption = null where id = $1`, [await postOf(db, burst[0]!)]);

export async function openCaptionRemovalWorld(options: { migrated: boolean }) {
  const db = await openPostsWorld({ migrated: true });
  await db.query(`update public.photos set occasion_note = null where id = $1`, [savedTheNewWay]);
  if (options.migrated) await db.exec(captionRemovalUp());
  return db;
}
