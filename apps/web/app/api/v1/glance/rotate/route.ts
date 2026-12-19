import { isAdmin } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { siteUrl, workerEnv } from "@/lib/env";
import { prepareGlancePost } from "@/lib/glance-post";
import { familyGlanceUrl, replaceGlanceToken } from "@/lib/glance-store";
import { json } from "@/lib/http";

export async function POST(request: Request) {
  const prepared = await prepareGlancePost(request);
  if ("error" in prepared) return prepared.error;
  if (!isAdmin(prepared.role)) return json({ error: apiErrors.forbidden }, 403);
  const token = await replaceGlanceToken(prepared.service, prepared.secret);
  if (!token) return json({ error: apiErrors.glanceUnavailable }, 503);
  return json({ url: familyGlanceUrl(siteUrl(request, workerEnv()), token) });
}
