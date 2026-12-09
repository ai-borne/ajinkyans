import { glanceLinkSchema, hasArchiveAccess, readVouchingEnabled } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { authedClient, json } from "./http";
import { glanceSecret, glanceService, type GlanceDb } from "./glance-store";

export async function prepareGlancePost(request: Request): Promise<
  | { error: Response }
  | { userId: string; role: string; service: GlanceDb; secret: string }
> {
  const payload = await request.json().catch(() => ({}));
  const parsed = glanceLinkSchema.safeParse(payload);
  if (!parsed.success) return { error: json({ error: apiErrors.glanceUnavailable }, 400) };
  const auth = await authedClient(request);
  if ("error" in auth) return { error: auth.error };
  const [{ data: profile }, flag] = await Promise.all([
    auth.client.from("profiles").select("status, role").eq("id", auth.userId).maybeSingle(),
    auth.client.rpc("vouching_enabled"),
  ]);
  if (!hasArchiveAccess(profile?.status, readVouchingEnabled(flag.data))) {
    return { error: json({ error: apiErrors.forbidden }, 403) };
  }
  const service = glanceService();
  const secret = glanceSecret();
  if (!service || !secret || !profile) return { error: json({ error: apiErrors.glanceUnavailable }, 503) };
  return { userId: auth.userId, role: profile.role, service, secret };
}
