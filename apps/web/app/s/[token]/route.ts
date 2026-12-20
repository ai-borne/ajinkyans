import { NextResponse } from "next/server";
import { SHARE_COOKIE, SHARE_COOKIE_SECONDS, familyCookieOptions } from "@/lib/family-cookie";
import { acceptShareToken, type ShareNotice } from "@/lib/share-entry";

// Opening a batch family link. The token is checked once here; the browser keeps only the link's hash, in a private
// cookie, and lands on /shared, whose address never holds the token. Nothing is indexed, kept or passed on as a referrer.
function privateRedirect(url: URL, notice?: ShareNotice) {
  const target = new URL("/shared", url.origin);
  if (notice) target.searchParams.set("notice", notice);
  const response = NextResponse.redirect(target);
  response.headers.set("X-Robots-Tag", "noindex, noimageindex, noarchive");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const url = new URL(request.url);
  const { token } = await context.params;
  try {
    const accepted = await acceptShareToken(request, token);
    if (!accepted) return privateRedirect(url);
    if ("notice" in accepted) return privateRedirect(url, accepted.notice);
    const response = privateRedirect(url);
    response.cookies.set(SHARE_COOKIE, accepted.hash, familyCookieOptions(url.protocol, SHARE_COOKIE_SECONDS));
    return response;
  } catch {
    return privateRedirect(url);
  }
}
