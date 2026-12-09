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
];

function isPrivate(pathname: string) {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({ request });
  if (isPrivate(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, noimageindex, noarchive");
    response.headers.set("Cache-Control", "private, no-store");
  }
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|og.png|manifest.webmanifest|sw.js).*)"],
};
