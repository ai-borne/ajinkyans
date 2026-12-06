import { apiErrors } from "@/content/api";
import { authedClient, json } from "@/lib/http";

export async function POST(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const body = (await request.json().catch(() => null)) as { profileId?: unknown; passoutYear?: unknown } | null;
  if (typeof body?.profileId !== "string" || typeof body.passoutYear !== "number") {
    return json({ error: apiErrors.captainInput }, 400);
  }
  const { error } = await auth.client.rpc("appoint_captain", { target: body.profileId, year: body.passoutYear });
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
}
