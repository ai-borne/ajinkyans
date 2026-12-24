import { vi } from "vitest";
import { readFeedRequest } from "@ajinkyans/core";
import { FEED_PATH, cardFromFeedRow, type FeedCard, type FeedPageRequest } from "@ajinkyans/core/client";

export type AskedPage = Required<FeedPageRequest>;
type Row = Parameters<typeof cardFromFeedRow>[0];

/**
 * Stands in for the app's own /api/v1/feed: answers each page the browser asks for with the rows the test gives, as the cards
 * the real route makes of them, and keeps what was asked. The real reader checks each address, so an address the server would
 * refuse fails here too, and a call to anywhere else fails the test.
 */
export function fakeFeed(answer: (asked: AskedPage, turn: number) => readonly unknown[] | "fails") {
  const asked: AskedPage[] = [];
  const fetched = vi.fn(async (path: string) => {
    const url = new URL(path, "https://ajinkyans.test");
    if (url.pathname !== FEED_PATH) throw new Error(`the list must not call ${url.pathname}`);
    const request = readFeedRequest(url.searchParams);
    if (!request) return Response.json({}, { status: 400 });
    asked.push(request);
    const rows = answer(request, asked.length - 1);
    return rows === "fails" ? Response.json({}, { status: 503 }) : Response.json({ photos: toCards(rows) });
  });
  vi.stubGlobal("fetch", fetched);
  return { asked, fetched };
}

/** The cards the server makes of these rows. */
export const toCards = (rows: readonly unknown[]): FeedCard[] => rows.map((row) => cardFromFeedRow(row as Row));
