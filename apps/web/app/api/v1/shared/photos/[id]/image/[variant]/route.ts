import { FAMILY_IMAGE_VARIANTS } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { workerEnv } from "@/lib/env";
import { SHARE_COOKIE, readCookie } from "@/lib/family-cookie";
import { familyService } from "@/lib/family-service";
import { sharedImageViewer } from "@/lib/shared-image";
import { servePhotoImage, validImageRequest } from "@/lib/photo-image";
import { getPhotoObject } from "@/lib/r2";
import { json } from "@/lib/responses";

// A batch family link's picture: the thumbnail or the screen-size copy only, of a photograph the cookie's live link shows.
export async function GET(request: Request, context: { params: Promise<{ id: string; variant: string }> }) {
  const { id, variant } = await context.params;
  // A bad id or a copy a family link may not show is refused before the database is asked anything.
  if (!validImageRequest(id, variant, FAMILY_IMAGE_VARIANTS)) return json({ error: apiErrors.badPhotoRequest }, 400);
  const service = familyService();
  if (!service) return json({ error: apiErrors.shareUnavailable }, 503);
  return servePhotoImage({
    request,
    id,
    variant,
    viewer: sharedImageViewer(readCookie(request.headers.get("cookie"), SHARE_COOKIE), service),
    read: (key) => getPhotoObject(workerEnv(), key),
    allowed: FAMILY_IMAGE_VARIANTS,
  });
}
