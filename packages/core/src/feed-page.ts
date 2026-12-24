import type { FeedCard } from "./feed-card";
import type { FeedFilters } from "./queries";

// One page of the Feed, a Batch page or Me, as the website and a later Android or iPhone app ask the server for it. The server
// reads it through the member's own session, so the database's rules decide what comes back, and adds to each card the proof
// that lets its pictures load without asking the database again (apps/web/lib/photo-link.ts).
export const FEED_PATH = "/api/v1/feed";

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
} as const;
export const FEED_MINE = "1";

/** `mine` asks for the signed-in member's own photographs. The server knows whose they are, so nobody can name somebody else. */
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
  return params.size > 0 ? `${FEED_PATH}?${params}` : FEED_PATH;
}

/** Throws for anything but a list, so a failure is never shown as an empty archive. */
export async function fetchFeedPage(ask: AskServer, request: FeedPageRequest): Promise<FeedCard[]> {
  const answer = await ask(feedPagePath(request));
  const body = answer.ok ? ((await answer.json()) as { photos?: unknown }) : null;
  if (!Array.isArray(body?.photos)) throw new Error(`feed ${answer.status}`);
  return body.photos as FeedCard[];
}

/**
 * A page read again brings new proofs, and so new addresses, for the same pictures. Each photograph whose files have not changed
 * keeps the address it had, so a picture already on the screen is not loaded a second time. One that has run out still works.
 */
export function keepLinks(before: readonly FeedCard[] | undefined, now: FeedCard[]): FeedCard[] {
  if (!before) return now;
  const had = new Map(before.map((card) => [card.id, card]));
  return now.map((card) => {
    const same = had.get(card.id);
    return same && same.updated_at === card.updated_at ? { ...card, link: same.link } : card;
  });
}
