import { SHARE_HASH_PATTERN, fetchSharedPosts, readSharedRequest } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { SHARE_COOKIE, readCookie } from "@/lib/family-cookie";
import { familyService } from "@/lib/family-service";
import { json } from "@/lib/responses";

// One page of a batch family link's posts, or one of them with all its photographs, for the visitor whose cookie holds the link's
// hash. The database's one rule decides what the link shows (nothing once it is revoked or expired), and no member's name, tag or
// id is in what it answers.
export async function GET(request: Request) {
  const hash = readCookie(request.headers.get("cookie"), SHARE_COOKIE);
  if (!hash || !SHARE_HASH_PATTERN.test(hash)) return json({ error: apiErrors.familyLinkDenied }, 401);
  const asked = readSharedRequest(new URL(request.url).searchParams);
  if (!asked) return json({ error: apiErrors.familyLinkDenied }, 400);
  const service = familyService();
  if (!service) return json({ error: apiErrors.shareUnavailable }, 503);
  const page = await fetchSharedPosts(service, hash, asked);
  return page.ok ? json({ posts: page.posts }) : json({ error: apiErrors.shareUnavailable }, 503);
}
