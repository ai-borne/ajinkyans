import { TOGETHER_ID } from "./fake-accounts.ts";
import type { FakeRequest } from "./fake-http.ts";

// For one made-up member, the app's server gets who they are and their photographs only if it asks for both at once: each
// waits for the other, and one that waits alone is refused. So a page that asks for one after the other cannot be drawn. A later
// page of photographs has no partner and is answered at once.

const WAITS_MS = 1_500;
const PAIR = ["/rest/v1/rpc/viewer_context", "/rest/v1/rpc/feed_photos"];

export type Together = (request: FakeRequest, memberId: string | null) => Promise<boolean>;

/** True when the request may be answered: it is not one of the pair, or its partner came while it waited. */
export function together(waitsMs = WAITS_MS): Together {
  const waiting = new Map<string, () => void>();
  return async ({ path, body }, memberId) => {
    if (memberId !== TOGETHER_ID || typeof body.p_cursor_id === "string" || !PAIR.includes(path)) return true;
    const partner = PAIR.find((each) => each !== path)!;
    const letGo = waiting.get(partner);
    if (letGo) {
      waiting.delete(partner);
      letGo();
      return true;
    }
    return new Promise((resolve) => {
      const alone = setTimeout(() => {
        waiting.delete(path);
        resolve(false);
      }, waitsMs);
      waiting.set(path, () => {
        clearTimeout(alone);
        resolve(true);
      });
    });
  };
}
