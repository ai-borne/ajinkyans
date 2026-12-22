import { SHARE_HASH_PATTERN, fetchSharedPhotos, sharedCursorSchema, withPhotoVersions } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { SHARE_COOKIE, readCookie } from "@/lib/family-cookie";
import { familyService } from "@/lib/family-service";
import { sharedCards } from "@/lib/shared-cards";
import { json } from "@/lib/responses";

// One page of a batch family link's photographs, for the visitor whose cookie holds the link's hash. The database's one
// rule decides what the link shows (nothing once it is revoked or expired); only the photograph's own facts leave.
export async function GET(request: Request) {
  const hash = readCookie(request.headers.get("cookie"), SHARE_COOKIE);
  if (!hash || !SHARE_HASH_PATTERN.test(hash)) return json({ error: apiErrors.familyLinkDenied }, 401);
  const url = new URL(request.url);
  const parsed = sharedCursorSchema.safeParse({ createdAt: url.searchParams.get("createdAt"), id: url.searchParams.get("id") });
  if (!parsed.success) return json({ error: apiErrors.familyLinkDenied }, 400);
  const service = familyService();
  if (!service) return json({ error: apiErrors.shareUnavailable }, 503);
  const { createdAt, id } = parsed.data;
  const page = await fetchSharedPhotos(service, hash, createdAt && id ? { createdAt, id } : null);
  if (!page.ok) return json({ error: apiErrors.shareUnavailable }, 503);
  // The server's client reads the version and shape of exactly the photographs the rule just listed.
  return json({ photos: sharedCards(await withPhotoVersions(service, page.photos)) });
}
