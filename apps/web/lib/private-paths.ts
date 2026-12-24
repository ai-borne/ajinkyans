import { RETIRED_LINK_PREFIXES } from "./retired-links.ts";

// Where a batch family link opens: the link's token follows it in the address.
export const FAMILY_LINK_PREFIX = "/s";

// Every address that holds member content or member actions. The one list: middleware sends these no-store and
// noindex, robots.txt tells crawlers to keep out, and the service worker's tests prove it never caches any of them, but for
// the photographs the server marks for the member's own device (packages/core/src/device-photos.ts).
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
  FAMILY_LINK_PREFIX,
  "/shared",
] as const;

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
