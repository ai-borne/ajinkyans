import { FAKE_KEYS } from "../lib/e2e-env.ts";
import { answer, type FakeAnswer, type FakeRequest } from "./fake-http.ts";

// Every picture the app's server sends begins with looking up that one photograph. The fake backend writes each down, so a test
// can tell a picture that came from the device from one that was asked for. A browser cannot be asked: Safari's engine does not
// show what a service worker fetches.

export const LOOKUPS_PATH = "/made-up/photo-lookups";

const ONE_PHOTO = /^eq\.(.+)$/;

/** The one photograph a request asks for by its id, or null when it asks for something else. */
export const onePhoto = ({ method, path, query }: FakeRequest): string | null =>
  method === "GET" && path === "/rest/v1/photos" ? (ONE_PHOTO.exec(query.get("id") ?? "")?.[1] ?? null) : null;

export type Lookups = (request: FakeRequest) => FakeAnswer | null;

/** Notes each lookup and lets it through, and answers a test that asks which there have been. */
export function lookups(): Lookups {
  const seen: string[] = [];
  return (request) => {
    const id = onePhoto(request);
    if (id) seen.push(id);
    return request.method === "GET" && request.path === LOOKUPS_PATH ? answer(200, seen) : null;
  };
}

/** The photographs the app's server has looked up so far, in order. */
export async function photoLookups(backend: string): Promise<string[]> {
  return (await (await fetch(`${backend}${LOOKUPS_PATH}`, { headers: { apikey: FAKE_KEYS.anon } })).json()) as string[];
}
