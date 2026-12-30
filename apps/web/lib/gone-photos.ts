import type { Query, QueryClient } from "@tanstack/react-query";
import { CARD_LIST_ROOTS, photoIdPattern, photosGone, type FeedPost } from "@ajinkyans/core/client";
import { devicePhotos } from "./device-photos";

// Whatever tells the app that a photograph is not there any more has its copies on this device wiped at once: a list without it, a "not
// found" about it, or a notice that can no longer be opened (view-models/use-notices.ts). A picture that is asked for and not found is
// seen to by the store itself. If a photograph was only out of sight for a moment, it is loaded again the next time it is shown.

type Forget = (photoId: string) => Promise<void>;
const forgetHere: Forget = (photoId) => devicePhotos().forget(photoId);

const NOT_THERE = 404;
const ABOUT_PHOTO = /^\/api\/v1\/photos\/([^/?]+)/;
const PHOTO_PAGE = /^\/photo\/([^/?]+)/;

function forgetIn(pattern: RegExp, address: string, forget: Forget): void {
  const id = pattern.exec(address)?.[1];
  if (id && photoIdPattern.test(id)) void forget(id);
}

/** Looks at one answer from a member route. */
export function noteGonePhoto(status: number, path: string, forget: Forget = forgetHere): void {
  if (status === NOT_THERE) forgetIn(ABOUT_PHOTO, path, forget);
}

/** For the page of a photograph that was not found. Any other address means nothing. */
export const forgetPhotoAt = (path: string, forget: Forget = forgetHere): void => forgetIn(PHOTO_PAGE, path, forget);

/** Compares every list of posts with what it was, each time it is read again, until it is told to stop. */
export function whenPhotosGo(queries: QueryClient, tell: (photoIds: ReadonlySet<string>) => void): () => void {
  const lists: readonly unknown[] = CARD_LIST_ROOTS;
  const cache = queries.getQueryCache();
  const seen = new WeakMap<object, readonly FeedPost[]>();
  const postsIn = ({ queryKey, state }: Query) => (lists.includes(queryKey[0]) && Array.isArray(state.data) ? (state.data as FeedPost[]) : null);
  for (const query of cache.getAll()) {
    const posts = postsIn(query);
    if (posts) seen.set(query, posts);
  }
  return cache.subscribe(({ query, type }) => {
    const now = type === "added" || type === "updated" ? postsIn(query) : null;
    const before = seen.get(query);
    if (!now || before === now) return;
    seen.set(query, now);
    const gone = new Set(before ? photosGone(before, now) : []);
    if (gone.size > 0) tell(gone);
  });
}

/** Wipes from this device what the lists of a visit lose. */
export const watchForGonePhotos = (queries: QueryClient, forget: Forget = forgetHere): void =>
  void whenPhotosGo(queries, (photoIds) => photoIds.forEach((id) => void forget(id)));
