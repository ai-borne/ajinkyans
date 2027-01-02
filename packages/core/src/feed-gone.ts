import { PHOTO_PAGE_SIZE } from "./constants";
import { isWholePost, type FeedPost } from "./feed-post";

// A list of posts read again tells which photographs are not there any more: removed, held for review, or by somebody now blocked. The
// website and a later app wipe the device's own copies of those (apps/web/lib/gone-photos.ts).

// The order of every list: newest first, and by id where two have the same time.
const comesBefore = (one: FeedPost, other: FeedPost) => (one.created_at === other.created_at ? one.id > other.id : one.created_at > other.created_at);

function goneFromPost(before: FeedPost, now: FeedPost): string[] {
  const there = new Set(now.photos.map(({ id }) => id));
  // With only a post's first photographs in hand, the last ones may have been pushed out by one that came late.
  const lastKept = before.photos.map(({ id }) => there.has(id)).lastIndexOf(true);
  const known = isWholePost(now) ? before.photos : before.photos.slice(0, lastKept + 1);
  return known.filter(({ id }) => !there.has(id)).map(({ id }) => id);
}

/** The photographs of the list as it was that the same list no longer has. Those that newer posts pushed off the end of a page are not among them. */
export function photosGone(before: readonly FeedPost[], now: readonly FeedPost[]): string[] {
  const posts = new Map(now.map((post) => [post.id, post]));
  const last = now.length < PHOTO_PAGE_SIZE ? undefined : now.at(-1);
  return before.flatMap((post) => {
    const same = posts.get(post.id);
    if (same) return goneFromPost(post, same);
    return !last || comesBefore(post, last) ? post.photos.map(({ id }) => id) : [];
  });
}
