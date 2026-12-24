// The browser is asked to empty its own cache, and to keep nothing of the answer that asks. Only the cache is named. Browsers
// that do not know the header ignore it. The photographs kept for a member (lib/device-photos.ts) are wiped by the page.
const emptiesTheCache = { "Clear-Site-Data": '"cache"', "Cache-Control": "private, no-store" } as const;

// The answer to a sign-out, whose session is ended on the server. The header is a second precaution here: member photographs are
// never given to the browser's own cache in the first place (lib/photo-keeping.ts).
export function signedOutResponse(requestUrl: string): Response {
  return new Response(null, { status: 303, headers: { Location: new URL("/", requestUrl).toString(), ...emptiesTheCache } });
}

// The same request in an ordinary answer, for a page to ask for (lib/old-copies.ts).
export function clearedCacheResponse(): Response {
  return new Response(null, { status: 204, headers: emptiesTheCache });
}
