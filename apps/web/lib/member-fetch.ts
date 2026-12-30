import { noteGonePhoto } from "./gone-photos";
import { leaveSession } from "./leave-session";

type Ask = (path: string, init?: RequestInit) => Promise<Response>;

// How every member route says that nobody is signed in any more (lib/responses.ts, signInRequired).
export const SESSION_ENDED = 401;

/** Looks at one answer from a member route: if the session has ended, the visit ends with it. */
export function noteSessionEnd(status: number, sessionEnded: () => void = () => void leaveSession()): void {
  if (status === SESSION_ENDED) sessionEnded();
}

/** The one way member screens call the app's own routes. The answer is handed back as it is. */
export async function memberFetch(
  path: string,
  init?: RequestInit,
  world: { fetch: Ask; sessionEnded?: () => void; photoGone?: (status: number, path: string) => void } = { fetch: (to, how) => fetch(to, how) },
): Promise<Response> {
  const answer = await world.fetch(path, init);
  noteSessionEnd(answer.status, world.sessionEnded);
  (world.photoGone ?? noteGonePhoto)(answer.status, path);
  return answer;
}
