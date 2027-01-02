import { vi } from "vitest";
import { keptPhotosSchema, readFeedRequest } from "@ajinkyans/core";
import { FEED_PATH, GONE_PHOTOS_PATH, postFromRow, type FeedPageRequest, type FeedPost } from "@ajinkyans/core/client";

export type AskedPage = Required<FeedPageRequest>;
type PostRow = Parameters<typeof postFromRow>[0];
// A photograph that is a post by itself, with what is its own and what is its post's in one row.
type Row = Omit<PostRow, "caption" | "photo_count" | "held" | "photos"> & PostRow["photos"][number] & { occasion_note: string | null };

/**
 * Stands in for the app's own /api/v1/feed: answers each page the browser asks for with the rows the test gives, each as the post
 * the real route makes of it, and keeps what was asked. The real reader checks each address, so an address the server would
 * refuse fails here too, and a call to anywhere else fails the test. `gone` answers the question which of some photographs are gone.
 */
export function fakeFeed(answer: (asked: AskedPage, turn: number) => readonly unknown[] | "fails", gone: (photoIds: string[]) => unknown = () => []) {
  const asked: AskedPage[] = [];
  const questions: string[][] = [];
  const fetched = vi.fn(async (path: string, init?: RequestInit) => {
    const url = new URL(path, "https://ajinkyans.test");
    if (url.pathname === GONE_PHOTOS_PATH) {
      const { photoIds } = keptPhotosSchema.parse(JSON.parse(String(init?.body)));
      questions.push(photoIds);
      const named = await gone(photoIds);
      return named instanceof Response ? named : Response.json({ gone: named });
    }
    if (url.pathname !== FEED_PATH) throw new Error(`the list must not call ${url.pathname}`);
    const request = readFeedRequest(url.searchParams);
    if (!request) return Response.json({}, { status: 400 });
    asked.push(request);
    const rows = answer(request, asked.length - 1);
    return rows === "fails" ? Response.json({}, { status: 503 }) : Response.json({ posts: toPosts(rows) });
  });
  vi.stubGlobal("fetch", fetched);
  return { asked, questions, fetched };
}

/** The posts the server makes of these rows. A row that already holds photographs is a post as the database answers it. */
export const toPosts = (rows: readonly unknown[]): FeedPost[] =>
  rows.map((row) => {
    if ((row as PostRow).photos) return postFromRow(row as PostRow);
    const photo = row as Row;
    return postFromRow({ ...photo, caption: photo.occasion_note, photo_count: 1, held: photo.moderation_status !== "clear", photos: [photo] });
  });
