import type { FeedCard, FeedPost } from "@ajinkyans/core/client";

const photoOf = ({ id, capture_year, capture_on, tagged_usernames, updated_at, width, height, held, like_count, liked_by_me, link }: FeedCard) => ({
  id, capture_year, capture_on, tagged_usernames, updated_at: updated_at ?? null, width: width ?? null, height: height ?? null, held: held ?? null, like_count, liked_by_me, link,
});

/** One post holding these photographs, its words the first one's. It takes the first one's id, so a post of one is easy to name. */
export function postOf(cards: readonly FeedCard[], over: Partial<FeedPost> = {}): FeedPost {
  const [first] = cards;
  const { id, uploader_id, uploader_username, batch_year, house, occasion, occasion_note, created_at } = first!;
  return {
    id, uploader_id, uploader_username, batch_year, house, occasion, created_at,
    caption: occasion_note,
    tagged_usernames: [...new Set(cards.flatMap((card) => card.tagged_usernames))],
    held: cards.some((card) => card.held === true),
    photo_count: cards.length,
    photos: cards.map(photoOf),
    ...over,
  };
}

/** A post of its own for each photograph. */
export const postsOf = (cards: readonly FeedCard[]): FeedPost[] => cards.map((card) => postOf([card]));
