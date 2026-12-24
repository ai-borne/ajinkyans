import { UNLUCKY_ID } from "./fake-accounts.ts";
import type { FakeRequest } from "./fake-http.ts";

// For one made-up member, the first reading of the photographs after each sign-in fails and the ones after it work. The first is
// the server's own, for the page it is drawing, so this shows that the browser then asks again.

export type Unlucky = (request: FakeRequest, memberId: string | null) => boolean;

/** True when the request has to fail. */
export function unlucky(): Unlucky {
  const failed = new Set<string>();
  return ({ path, token }, memberId) => {
    if (memberId !== UNLUCKY_ID || path !== "/rest/v1/rpc/feed_photos" || !token || failed.has(token)) return false;
    failed.add(token);
    return true;
  };
}
