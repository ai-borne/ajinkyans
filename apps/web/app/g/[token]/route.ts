import { NextResponse } from "next/server";
import { GLANCE_COOKIE, GLANCE_COOKIE_SECONDS, familyCookieOptions } from "@/lib/family-cookie";
import { acceptGlanceToken } from "@/lib/glance-entry";

function privateRedirect(url: URL, notice?: "replaced" | "limited") {
  const target = new URL("/glance", url.origin);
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
    const accepted = await acceptGlanceToken(request, token);
    if (!accepted) return privateRedirect(url);
    if ("notice" in accepted) return privateRedirect(url, accepted.notice);
    const response = privateRedirect(url);
    response.cookies.set(GLANCE_COOKIE, accepted.hash, familyCookieOptions(url.protocol, GLANCE_COOKIE_SECONDS));
    return response;
  } catch {
    return privateRedirect(url);
  }
}
