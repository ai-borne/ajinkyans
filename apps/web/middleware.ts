import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "cloudflare:workers";

const PRIVATE_PREFIXES = [
  "/onboarding",
  "/waiting",
  "/archive",
  "/batch",
  "/photo",
  "/upload",
  "/directory",
  "/me",
  "/admin",
  "/review",
  "/notifications",
  "/enter",
  "/api",
  "/g",
  "/glance",
];

function isPrivate(pathname: string) {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function isGlance(pathname: string) {
  return pathname === "/glance" || pathname.startsWith("/glance/") || pathname === "/g" || pathname.startsWith("/g/");
}

export async function middleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-ajinkyans-glance", isGlance(request.nextUrl.pathname) ? "1" : "0");
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (isPrivate(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, noimageindex, noarchive");
    response.headers.set("Cache-Control", "private, no-store");
  }
  if (isGlance(request.nextUrl.pathname)) response.headers.set("Referrer-Policy", "no-referrer");
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    const supabase = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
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
    await supabase.auth.getUser();
  }
  return response;
}

// Photograph images are left out, for members and for the family link. Their routes set their own private cache
// headers and check the sign-in or the family cookie themselves. Running this middleware on each of a page's many
// images would add a login check to every one, and its no-store would undo the images' cache.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|og.png|manifest.webmanifest|sw.js|api/v1/photos/[0-9a-f-]{36}/image/(?:thumb|display|master)$|api/v1/glance/photos/[0-9a-f-]{36}/image/(?:thumb|display)$).*)",
  ],
};
