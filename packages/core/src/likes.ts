import { PHOTO_PAGE_MAX } from "./constants";
import type { CoreClient } from "./queries";

export type LikeSummary = { photoId: string; likeCount: number; likedByMe: boolean };

// "too_many": more ids than one page, refused before asking (the database refuses them too).
// "failed": the database refused, answered with something odd, or the call itself went wrong.
export type LikeSummaryResult = { ok: true; summaries: LikeSummary[] } | { ok: false; reason: "too_many" | "failed" };
export type LikeResult = { ok: true } | { ok: false; reason: "failed" };

type LikeClient = Pick<CoreClient, "rpc" | "from">;

// Counts for the photographs on one page, in one call. The database answers only for photographs the caller can read,
// and never says who liked.
export async function fetchLikeSummary(client: LikeClient, photoIds: readonly string[]): Promise<LikeSummaryResult> {
  if (photoIds.length === 0) return { ok: true, summaries: [] };
  if (photoIds.length > PHOTO_PAGE_MAX) return { ok: false, reason: "too_many" };
  try {
    const { data, error } = await client.rpc("photo_like_summary", { p_photo_ids: [...photoIds] });
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    return {
      ok: true,
      summaries: data.map((row) => ({ photoId: row.photo_id, likeCount: row.like_count, likedByMe: row.liked_by_me })),
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// Only the photograph's id is sent: the database fills in the liker from the session and its rules decide whether the
// like is allowed. A like that is already there is left as it is, so liking twice is not an error.
export async function likePhoto(client: LikeClient, photoId: string): Promise<LikeResult> {
  return settled(() =>
    client.from("photo_likes").upsert({ photo_id: photoId }, { onConflict: "photo_id,profile_id", ignoreDuplicates: true }),
  );
}

// Removes by the photograph's id only; the row rules keep it to the member's own like.
export async function unlikePhoto(client: LikeClient, photoId: string): Promise<LikeResult> {
  return settled(() => client.from("photo_likes").delete().eq("photo_id", photoId));
}

async function settled(call: () => PromiseLike<{ error: unknown }>): Promise<LikeResult> {
  try {
    const { error } = await call();
    return error ? { ok: false, reason: "failed" } : { ok: true };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
