import { queryOptions } from "@tanstack/react-query";
import { fetchFeedPage, type AskServer } from "./feed-page";
import type { FeedCursor } from "./feed-query";
import { cardsReadAgain } from "./queries";

// The member whose photographs Me lists. Only the id is needed: the name and number on each card come with the card.
export type MyPhotosOwner = { id: string };

// Every page of one member's list starts with this, so a refresh after an upload can drop them all at once.
export function myPhotosOwnerKey(ownerId: string) {
  return ["my-photos", ownerId] as const;
}

export function myPhotosKey(ownerId: string, cursor: FeedCursor | null) {
  return [...myPhotosOwnerKey(ownerId), cursor?.createdAt ?? null, cursor?.id ?? null] as const;
}

/**
 * One page of the member's own photographs, newest posted first, held ones included: the Feed's one call, asked for the member
 * who is signed in. It runs through their own session, so the database's row rules decide what comes back (they already
 * let an uploader see their own held photographs, and hide removed ones). A row that is somehow not theirs is dropped
 * all the same.
 */
export async function fetchMyPhotos(ask: AskServer, ownerId: string, cursor: FeedCursor | null) {
  const photos = await fetchFeedPage(ask, { mine: true, cursor });
  return photos.filter((photo) => photo.uploader_id === ownerId);
}

export function myPhotosQueryOptions(ask: AskServer, ownerId: string, cursor: FeedCursor | null) {
  return queryOptions({
    queryKey: myPhotosKey(ownerId, cursor),
    queryFn: () => fetchMyPhotos(ask, ownerId, cursor),
    structuralSharing: cardsReadAgain,
  });
}
