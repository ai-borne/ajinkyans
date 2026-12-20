import { GLANCE_IMAGE_VARIANTS } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { workerEnv } from "@/lib/env";
import { glanceImageViewer } from "@/lib/glance-image";
import { GLANCE_COOKIE, readCookie } from "@/lib/family-cookie";
import { familyService } from "@/lib/family-service";
import { matchingGlanceHash } from "@/lib/glance-store";
import { json } from "@/lib/http";
import { servePhotoImage, validImageRequest } from "@/lib/photo-image";
import { getPhotoObject } from "@/lib/r2";

export async function GET(request: Request, context: { params: Promise<{ id: string; variant: string }> }) {
  const { id, variant } = await context.params;
  // A bad id or a copy the family link may not show is refused before the database is asked anything.
  if (!validImageRequest(id, variant, GLANCE_IMAGE_VARIANTS)) return json({ error: apiErrors.badPhotoRequest }, 400);
  const service = familyService();
  if (!service) return json({ error: apiErrors.glanceUnavailable }, 503);
  const hash = await matchingGlanceHash(service, readCookie(request.headers.get("cookie"), GLANCE_COOKIE));
  return servePhotoImage({
    request,
    id,
    variant,
    viewer: glanceImageViewer(hash, service),
    read: (key) => getPhotoObject(workerEnv(), key),
    allowed: GLANCE_IMAGE_VARIANTS,
  });
}
