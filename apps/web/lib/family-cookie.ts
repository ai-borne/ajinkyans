import { SHARE_LINK_HOURS } from "@ajinkyans/core";

// The two family cookies. Each holds only a link's hash, never its token, and is private to this site: the whole-archive
// link's (until it ends) and a batch family link's (Phase 11), which lasts no longer than a link can.
export const GLANCE_COOKIE = "aj_glance";
export const SHARE_COOKIE = "aj_share";
export const GLANCE_COOKIE_SECONDS = 60 * 60 * 24 * 400;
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
