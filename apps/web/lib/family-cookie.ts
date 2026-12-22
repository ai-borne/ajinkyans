import { SHARE_LINK_HOURS } from "@ajinkyans/core";

// The family cookie holds only a link's hash, never its token, is private to this site, and lasts no longer than a link
// can (Phase 11).
export const SHARE_COOKIE = "aj_share";
export const SHARE_COOKIE_SECONDS = SHARE_LINK_HOURS * 60 * 60;

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decodeURIComponent(rest.join("="));
  }
  return null;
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
