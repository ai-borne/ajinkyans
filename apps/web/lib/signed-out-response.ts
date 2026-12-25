const neverKept = { "Cache-Control": "private, no-store" } as const;

// The answer to a sign-out, whose session is ended on the server. It must not ask for the cache to be cleared: Chrome holds the page
// back until that is done, more than a minute on a phone. Nothing of a member's is in that cache to begin with (lib/private-paths.ts,
// lib/photo-keeping.ts), and the photographs kept for a member (lib/device-photos.ts) are wiped by the page.
export function signedOutResponse(requestUrl: string): Response {
  return new Response(null, { status: 303, headers: { Location: new URL("/", requestUrl).toString(), ...neverKept } });
}

// The browser is asked to empty its own cache, in an ordinary answer that a page asks for in the background and nobody waits for
// (lib/old-copies.ts). Only the cache is named. Browsers that do not know the header ignore it.
export function clearedCacheResponse(): Response {
  return new Response(null, { status: 204, headers: { "Clear-Site-Data": '"cache"', ...neverKept } });
}
