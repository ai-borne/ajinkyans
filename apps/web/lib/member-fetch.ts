import { devicePhotos } from "./device-photos";

type Ask = (path: string, init?: RequestInit) => Promise<Response>;

// How every member route says that nobody is signed in any more (lib/http.ts, requireAuth).
const SESSION_ENDED = 401;

const clearDevice = () => void devicePhotos().clear();

/** Looks at one answer from a member route: if the session has ended, the photographs kept on the device go with it. */
export function noteSessionEnd(status: number, sessionEnded: () => void = clearDevice): void {
  if (status === SESSION_ENDED) sessionEnded();
}

/** The one way member screens call the app's own routes. The answer is handed back as it is. */
export async function memberFetch(
  path: string,
  init?: RequestInit,
  world: { fetch: Ask; sessionEnded?: () => void } = { fetch: (to, how) => fetch(to, how) },
): Promise<Response> {
  const answer = await world.fetch(path, init);
  noteSessionEnd(answer.status, world.sessionEnded);
  return answer;
}
