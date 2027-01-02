import { SHARE_LINK_HOURS } from "@ajinkyans/core";

// The family cookie holds only a link's hash, never its token, is private to this site, and lasts no longer than a link
// can (Phase 11).
export const SHARE_COOKIE = "aj_share";
export const SHARE_COOKIE_SECONDS = SHARE_LINK_HOURS * 60 * 60;

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decoded(rest.join("="));
  }
  return null;
}

// A browser sends back what we wrote. Anything that cannot be read is not ours, and counts as no cookie.
function decoded(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function familyCookieOptions(protocol: string, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: protocol === "https:",
    path: "/",
    maxAge,
  };
}
