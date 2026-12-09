import { displayUrlsSchema } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { glanceDisplayRows } from "@/lib/display-urls";
import { workerEnv } from "@/lib/env";
import { GLANCE_COOKIE, readCookie } from "@/lib/glance-cookie";
import { glanceService, matchingGlanceHash } from "@/lib/glance-store";
import { json } from "@/lib/http";
import { signedGetUrl } from "@/lib/r2";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: apiErrors.badPhotoRequest }, 400);
  }
  const parsed = displayUrlsSchema.safeParse(payload);
  if (!parsed.success) return json({ error: apiErrors.badPhotoRequest }, 400);
  const service = glanceService();
  if (!service) return json({ error: apiErrors.glanceUnavailable }, 503);
  const hash = await matchingGlanceHash(service, readCookie(request.headers.get("cookie"), GLANCE_COOKIE));
  if (!hash) return json({ error: apiErrors.glanceDenied }, 401);
  const { data, error } = await service
    .from("photos")
    .select("id, display_key, moderation_status, deleted_at")
    .in("id", parsed.data.ids)
    .eq("moderation_status", "clear")
    .is("deleted_at", null);
  if (error) return json({ error: apiErrors.glanceDenied }, 400);
  const selected = glanceDisplayRows(parsed.data.ids, data ?? []);
  const urls: { id: string; url: string }[] = [];
  for (const item of selected) {
    const url = await signedGetUrl(workerEnv(), item.key);
    if (!url) return json({ error: apiErrors.signedUrls }, 503);
    urls.push({ id: item.id, url });
  }
  return json({ urls });
}
