import { mapPostPhotos, type FeedPost } from "./feed-post";
import type { FeedFilters } from "./queries";

// One page of posts for the Feed, a Batch page or Me, as the website and a later Android or iPhone app ask the server for it. The server
// reads it through the member's own session, so the database's rules decide what comes back, and adds to each photograph the proof
// that lets its pictures load without asking the database again (apps/web/lib/photo-link.ts). A post comes with its first
// photographs; asked for by its id, it comes alone and with all of them. A batch family link's posts have the same shape.
export const FEED_PATH = "/api/v1/feed";
export const SHARED_FEED_PATH = "/api/v1/shared/photos";

/** What each part of a request is called in the address. feed-request.ts reads them back, and refuses any other. */
export const FEED_PARAMS = {
  batchYear: "batch",
  decade: "decade",
  house: "house",
  occasion: "occasion",
  schoolNumber: "schoolNumber",
  mine: "mine",
  createdAt: "createdAt",
  id: "id",
  postId: "post",
} as const;
export const FEED_MINE = "1";

/** `mine` asks for the signed-in member's own posts. The server knows whose they are, so nobody can name somebody else. */
export type FeedPageRequest = FeedFilters & { mine?: boolean };

/** How the app reaches its own server: the website's fetch with its cookie, or an app's with its token. */
export type AskServer = (path: string) => Promise<Response>;

export function feedPagePath({ mine, cursor, ...filters }: FeedPageRequest): string {
  const params = new URLSearchParams();
  const say = (name: keyof typeof FEED_PARAMS, value: string | number | null | undefined) => {
    if (value != null) params.set(FEED_PARAMS[name], String(value));
  };
  say("batchYear", filters.batchYear);
  say("decade", filters.decade);
  say("house", filters.house);
  say("occasion", filters.occasion);
  say("schoolNumber", filters.schoolNumber);
  say("mine", mine ? FEED_MINE : null);
  say("createdAt", cursor?.createdAt);
  say("id", cursor?.id);
  say("postId", filters.postId);
  return params.size > 0 ? `${FEED_PATH}?${params}` : FEED_PATH;
}

/** A family visitor asks for a page, or for one post. Which batch it is of is for the link to say, never the address. */
export function sharedPagePath(asked: Pick<FeedPageRequest, "cursor" | "postId">): string {
  return feedPagePath({ cursor: asked.cursor, postId: asked.postId }).replace(FEED_PATH, SHARED_FEED_PATH);
}

/** Throws for anything but a list, so a failure is never shown as an empty archive. */
export async function fetchFeedPage(ask: AskServer, request: FeedPageRequest): Promise<FeedPost[]> {
  const answer = await ask(feedPagePath(request));
  const body = answer.ok ? ((await answer.json()) as { posts?: unknown }) : null;
  if (!Array.isArray(body?.posts)) throw new Error(`feed ${answer.status}`);
  return body.posts as FeedPost[];
}

/**
 * A page read again brings new proofs, and so new addresses, for the same pictures. Each photograph whose files have not changed
 * keeps the address it had, so a picture already on the screen is not loaded a second time. One that has run out still works.
 */
export function keepLinks(before: readonly FeedPost[] | undefined, now: FeedPost[]): FeedPost[] {
  if (!before) return now;
  const had = new Map(before.flatMap((post) => post.photos.map((photo) => [photo.id, photo] as const)));
  return mapPostPhotos(now, (photo) => {
    const same = had.get(photo.id);
    return same && same.updated_at === photo.updated_at ? { ...photo, link: same.link } : photo;
  });
}
