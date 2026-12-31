import { KEPT_PHOTOS_ANSWER_MS } from "./constants";
import { within } from "./within";

// The website and a later Android or iPhone app keep copies of the photographs a member has seen (device-photos.ts). When the app opens it
// asks the server which of them the member may not see any more, and wipes those. Why one is on the list is never said.
export const GONE_PHOTOS_PATH = "/api/v1/photos/gone";

type Ask = (path: string, init: RequestInit) => Promise<Response>;
const ANSWERED = 200;

/** The ids to wipe, or null unless the answer is exactly a list of some of the ids that were asked, each named once. */
function goneAmong(asked: readonly string[], answer: unknown): string[] | null {
  const { gone, ...more } = (typeof answer === "object" && answer !== null ? answer : {}) as { gone?: unknown };
  if (!Array.isArray(gone) || Object.keys(more).length > 0) return null;
  const known = new Set<unknown>(asked);
  return gone.every((id) => known.delete(id)) ? (gone as string[]) : null;
}

async function question(ask: Ask, photoIds: readonly string[]): Promise<string[] | null> {
  try {
    const answer = await ask(GONE_PHOTOS_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ photoIds }) });
    return answer.status === ANSWERED ? goneAmong(photoIds, await answer.json()) : null;
  } catch {
    return null;
  }
}

/** One question, about no more than KEPT_PHOTOS_QUESTION.ids photographs. Null when no clear answer came in time: then nothing may be wiped. */
export const askGonePhotos = (ask: Ask, photoIds: readonly string[]): Promise<string[] | null> => within(KEPT_PHOTOS_ANSWER_MS, question(ask, photoIds), null);
