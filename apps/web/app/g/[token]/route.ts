import { NextResponse } from "next/server";
import { GLANCE_COOKIE, glanceCookieOptions } from "@/lib/glance-cookie";
import { acceptGlanceToken } from "@/lib/glance-entry";

function privateRedirect(url: URL) {
  const response = NextResponse.redirect(new URL("/glance", url.origin));
  response.headers.set("X-Robots-Tag", "noindex, noimageindex, noarchive");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const url = new URL(request.url);
  const { token } = await context.params;
  try {
    const hash = await acceptGlanceToken(request, token);
    const response = privateRedirect(url);
    if (!hash) return response;
    response.cookies.set(GLANCE_COOKIE, hash, glanceCookieOptions(url.protocol));
    return response;
  } catch {
    return privateRedirect(url);
  }
}
