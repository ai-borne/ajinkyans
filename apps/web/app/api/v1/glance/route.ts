import { apiErrors } from "@/content/api";
import { siteUrl, workerEnv } from "@/lib/env";
import { prepareGlancePost } from "@/lib/glance-post";
import { ensureGlanceToken, familyGlanceUrl } from "@/lib/glance-store";
import { json } from "@/lib/http";

export async function POST(request: Request) {
  const prepared = await prepareGlancePost(request);
  if ("error" in prepared) return prepared.error;
  const token = await ensureGlanceToken(prepared.service, prepared.secret, prepared.userId);
  if (!token) return json({ error: apiErrors.glanceUnavailable }, 503);
  return json({ url: familyGlanceUrl(siteUrl(request, workerEnv()), token) });
}
