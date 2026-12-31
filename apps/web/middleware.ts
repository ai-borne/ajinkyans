import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "cloudflare:workers";
import { isSignOutPath } from "@ajinkyans/core/sign-out";
import { FAMILY_LINK_PREFIX, isPrivatePath } from "./lib/private-paths";
import { refuseOtherSites } from "./lib/request-source";
import { retiredLinkResponse } from "./lib/retired-links";
import { timedSupabaseFetch } from "./lib/server-timing";
import { readSessionIdentity } from "./lib/session-claims";
import { sessionCookieOptions } from "./lib/session-cookie";

// Where a batch family link opens and where it is shown (Phase 11).
const FAMILY_PREFIXES = [FAMILY_LINK_PREFIX, "/shared"];

function isFamily(pathname: string) {
  return FAMILY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function middleware(request: NextRequest) {
  // A retired link is turned away before anything else, so it costs no session check.
  const retired = retiredLinkResponse(request.nextUrl);
  if (retired) return retired;
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const response = NextResponse.next();
  if (isPrivatePath(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, noimageindex, noarchive");
    response.headers.set("Cache-Control", "private, no-store");
  }
  if (isFamily(request.nextUrl.pathname)) response.headers.set("Referrer-Policy", "no-referrer");
  // Somebody who signs out needs no fresh sign-in, and must not wait for one: the two routes read the cookie themselves.
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && !isSignOutPath(request.nextUrl.pathname)) {
    const supabase = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { fetch: timedSupabaseFetch },
      cookieOptions: sessionCookieOptions(env.SITE_URL),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });
    // Checks the session on this server and, as before, refreshes the cookie when the token is near expiry. Whoever is asked next
    // decides what a session that could not be checked means.
    await readSessionIdentity(supabase.auth).catch(() => null);
  }
  return response;
}

// Left out: every file in public/ (a test checks each one), and photograph images, for members and for family
// links. The image routes set their own private cache
// headers and check the sign-in or the family cookie themselves. Running this middleware on each of a page's many
// images would add a login check to every one, and its no-store would undo the images' cache.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|fonts/|favicon.ico|apple-touch-icon.png|icon.svg|icon-192.png|icon-512.png|icon-maskable-512.png|og.png|manifest.webmanifest|sw.js|api/v1/photos/[0-9a-f-]{36}/image/(?:thumb|display|master)$|api/v1/shared/photos/[0-9a-f-]{36}/image/(?:thumb|display)$).*)",
  ],
};
