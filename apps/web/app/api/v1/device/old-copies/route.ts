import { clearedCacheResponse } from "@/lib/signed-out-response";

// Asks the caller's own browser to empty its cache (lib/old-copies.ts). It reads nothing and says nothing about anyone, so it
// needs no sign-in: it is also asked on the home page, after a sign-out. Emptying a cache can keep a phone busy for a minute, so
// only our own pages may ask. A browser too old to say where a request comes from is let through.
export async function POST(request: Request) {
  if ((request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  return clearedCacheResponse();
}
