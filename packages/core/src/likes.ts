import { mapPostPhotos, type FeedPost } from "./feed-post";
import type { CoreClient } from "./queries";
import { settleWrite, type WriteResult } from "./write-result";

// What the Like button shows for one photograph. The count is null until it is known; it never says who liked.
export type LikeView = { liked: boolean; count: number | null };
// The like facts a card carries from the call that listed it (feed_posts). Both are absent on a card that cannot be liked.
export type LikeFacts = { id: string; like_count?: number | null; liked_by_me?: boolean | null };

export type LikeResult = WriteResult;

type LikeClient = Pick<CoreClient, "from">;

// The first part of the key of every list of posts a screen holds (the Feed's and Batch pages, and Me's), so a like the
// server agreed to can be written into each page already in memory. The keys in queries.ts and my-photos.ts begin with them.
export const CARD_LIST_ROOTS = ["photos", "my-photos"] as const;

/** What a card shows for its likes: its own count and yes, or nothing known for a card that carries none. */
export function likeViewOf(card: Pick<LikeFacts, "like_count" | "liked_by_me">): LikeView {
  return { liked: card.liked_by_me === true, count: typeof card.like_count === "number" ? card.like_count : null };
}

/**
 * A list of posts with one photograph's likes set to a view. Every other post, and the list itself when it does not hold the
 * photograph (or the photograph carries no count to correct), is returned as it was.
 */
export function withLikeView(posts: readonly FeedPost[], photoId: string, view: LikeView): readonly FeedPost[] {
  if (view.count == null) return posts;
  const after = mapPostPhotos(posts, (photo) =>
    photo.id !== photoId || photo.like_count == null ? photo : { ...photo, like_count: view.count, liked_by_me: view.liked },
  );
  return after.some((post, at) => post !== posts[at]) ? after : posts;
}

// Only the photograph's id is sent: the database fills in the liker from the session and its rules decide whether the
// like is allowed. A like that is already there is left as it is, so liking twice is not an error.
export async function likePhoto(client: LikeClient, photoId: string): Promise<LikeResult> {
  return settleWrite(() =>
    client.from("photo_likes").upsert({ photo_id: photoId }, { onConflict: "photo_id,profile_id", ignoreDuplicates: true }),
  );
}

// Removes by the photograph's id only; the row rules keep it to the member's own like.
export async function unlikePhoto(client: LikeClient, photoId: string): Promise<LikeResult> {
  return settleWrite(() => client.from("photo_likes").delete().eq("photo_id", photoId));
}
