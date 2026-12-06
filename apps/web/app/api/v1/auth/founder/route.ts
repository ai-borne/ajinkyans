import { apiErrors } from "@/content/api";
import { authedClient, createServiceClient, json } from "@/lib/http";
import { workerEnv } from "@/lib/env";

export async function POST(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const env = workerEnv();
  const allow = (env.FOUNDER_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!auth.email || !allow.includes(auth.email.toLowerCase())) return json({ error: apiErrors.notFounder }, 403);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: apiErrors.serviceRole }, 503);
  const service = createServiceClient(env);
  const { error } = await service.rpc("promote_founder", { target: auth.userId });
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
}
