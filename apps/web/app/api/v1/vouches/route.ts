import { hashIp, readVouchingEnabled, vouchInputSchema } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { workerEnv } from "@/lib/env";
import { authedClient, clientIp, createServiceClient, json } from "@/lib/http";
import { readJson } from "@/lib/limited-body";
import { verifyTurnstile } from "@/lib/turnstile";
import { vouchRefusal } from "@/lib/vouch-refusal";

export async function POST(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const flag = await auth.client.rpc("vouching_enabled");
  if (!readVouchingEnabled(flag.error ? null : flag.data)) return json({ error: apiErrors.vouchClosed }, 403);
  const env = workerEnv();
  const body = await readJson(request, vouchInputSchema);
  if (!body.ok) return json({ error: apiErrors.choosePerson }, body.status);
  const allowed = await verifyTurnstile({
    token: body.data.turnstileToken,
    action: "vouch",
    secret: env.TURNSTILE_SECRET ?? "",
    hostnames: env.TURNSTILE_HOSTNAMES ?? "",
    remoteIp: clientIp(request),
  });
  if (!allowed) return json({ error: apiErrors.vouchCheckFailed }, 403);
  if (!env.IP_HASH_SALT) return json({ error: apiErrors.saltMissing }, 503);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: apiErrors.serviceRole }, 503);
  const ipHash = await hashIp(clientIp(request), env.IP_HASH_SALT);
  // The database takes a vouch from the server alone. Who vouches is who the sign-in service says is here, never what the request says.
  const { error } = await createServiceClient(env).rpc("vouch_by_server", {
    p_voucher: auth.userId,
    p_subject: body.data.subjectId,
    p_ip_hash: ipHash,
  });
  if (error) {
    const reason = vouchRefusal(error);
    if (!reason) reportServerError({ area: "server", step: "save", code: error.code });
    return json({ error: reason ?? copy.directory.failed }, 400);
  }
  return json({ ok: true });
}
