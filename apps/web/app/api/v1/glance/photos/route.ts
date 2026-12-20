import { PHOTO_PAGE_SIZE, glanceCursorSchema, withPhotoVersions } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { familyCards } from "@/lib/glance-cards";
import { GLANCE_COOKIE, readCookie } from "@/lib/family-cookie";
import { familyService } from "@/lib/family-service";
import { matchingGlanceHash } from "@/lib/glance-store";
import { json } from "@/lib/http";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = glanceCursorSchema.safeParse({
    captureOn: url.searchParams.get("captureOn"),
    createdAt: url.searchParams.get("createdAt"),
    id: url.searchParams.get("id"),
  });
  if (!parsed.success) return json({ error: apiErrors.glanceDenied }, 400);
  const service = familyService();
  if (!service) return json({ error: apiErrors.glanceUnavailable }, 503);
  const hash = await matchingGlanceHash(service, readCookie(request.headers.get("cookie"), GLANCE_COOKIE));
  if (!hash) return json({ error: apiErrors.glanceDenied }, 401);
  const { data, error } = await service.rpc("glance_photos", {
    p_token_hash: hash,
    p_cursor_capture_on: parsed.data.captureOn,
    p_cursor_created_at: parsed.data.createdAt,
    p_cursor_id: parsed.data.id,
    p_limit: PHOTO_PAGE_SIZE,
  });
  if (error) return json({ error: apiErrors.glanceUnavailable }, 400);
  // The service client reads the version of exactly the photographs the glance search just returned. Names only leave.
  return json({ photos: familyCards(await withPhotoVersions(service, data ?? [])) });
}
