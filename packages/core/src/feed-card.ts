import type { HeldPhoto, PhotoCard } from "./database";
import type { FeedRow } from "./database-screens";
import { factsFromRow, type WithVersion } from "./photo-versions";

// A photograph's like facts come from the same call that listed it. Anything that is not a whole count, or not a yes or
// no, is treated as not known, never as a guess: a screen shows a count only when it is a number.
export const wholeCount = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null);
export const yesOrNo = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);

/** A photograph as every list and the viewer draw it: the card, and the facts about its files. */
export type FeedCard = WithVersion<PhotoCard>;

/**
 * The card a screen draws from one row of feed_photos. The row already carries when the files last changed, their size,
 * the status and the likes, so nothing is read again. The raw status goes no further than held (true, false, or null when
 * it could not be read), as it did when it was read in a second call. The uploader's school number goes no further at all.
 */
export function cardFromFeedRow(row: FeedRow): FeedCard {
  const { moderation_status, updated_at, width, height, like_count, liked_by_me, uploader_school_number: _number, decade: _decade, ...card } = row;
  return {
    ...card,
    ...factsFromRow({ updated_at, width, height, moderation_status }),
    like_count: wholeCount(like_count),
    liked_by_me: yesOrNo(liked_by_me),
  };
}

/** The review list's rows with the same facts a card has, from the call that listed them. */
export function cardsFromHeldRows(rows: readonly HeldPhoto[]): WithVersion<HeldPhoto>[] {
  return rows.map((row) => ({ ...row, ...factsFromRow(row) }));
}
