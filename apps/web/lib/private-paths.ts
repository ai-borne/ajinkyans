import { RETIRED_LINK_PREFIXES } from "./retired-links";

// Every address that holds member content or member actions. The one list: middleware sends these no-store and
// noindex, robots.txt tells crawlers to keep out, and the service worker's tests prove it never caches any of them.
// A test checks it against the app's folders, so a new member page cannot be left off.
export const PRIVATE_PREFIXES = [
  "/onboarding",
  "/waiting",
  "/archive",
  "/batch",
  "/photo",
  "/upload",
  "/directory",
  "/me",
  "/settings",
  "/review",
  "/notifications",
  "/enter",
  "/api",
  ...RETIRED_LINK_PREFIXES,
  "/s",
  "/shared",
] as const;

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
