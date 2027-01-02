import { apiErrors } from "@/content/api";
import { json } from "./responses";

const FROM = "sec-fetch-site";
const OUR_PAGES = "same-origin";
// What a browser says of a request that a page of another website made, one on a neighbouring name included.
const OTHER_SITES: readonly (string | null)[] = ["cross-site", "same-site"];
const ONLY_READS: readonly string[] = ["GET", "HEAD", "OPTIONS"];

/** The sign-in a request carries in its header, or null. The phone apps sign in this way; the website uses its cookie. */
export function bearerToken(request: Request): string | null {
  return /^bearer\s+(\S+)\s*$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

/** Whether one of our own pages asks. A browser too old to say where a request comes from is let through. */
export const fromOurPage = (request: Request): boolean => (request.headers.get(FROM) ?? OUR_PAGES) === OUR_PAGES;

/**
 * The refusal for a request that would change something, rests on the cookie and was made by another website; null for every other one.
 * A request with a sign-in token rests on that, which no website can make a browser send, so it is not looked at here.
 */
export function refuseOtherSites(request: Request): Response | null {
  if (ONLY_READS.includes(request.method) || bearerToken(request)) return null;
  return OTHER_SITES.includes(request.headers.get(FROM)) ? json({ error: apiErrors.forbidden }, 403) : null;
}
