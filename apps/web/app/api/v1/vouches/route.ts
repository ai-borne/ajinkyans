import { hashIp, readVouchingEnabled } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { workerEnv } from "@/lib/env";
import { authedClient, clientIp, json } from "@/lib/http";
import { verifyTurnstile } from "@/lib/turnstile";
import { vouchRefusal } from "@/lib/vouch-refusal";

export async function POST(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const flag = await auth.client.rpc("vouching_enabled");
  if (!readVouchingEnabled(flag.error ? null : flag.data)) return json({ error: apiErrors.vouchClosed }, 403);
  const env = workerEnv();
  const body = (await request.json().catch(() => null)) as { subjectId?: unknown; turnstileToken?: unknown } | null;
  const allowed = await verifyTurnstile({
    token: body?.turnstileToken,
    action: "vouch",
    secret: env.TURNSTILE_SECRET ?? "",
    hostnames: env.TURNSTILE_HOSTNAMES ?? "",
    remoteIp: clientIp(request),
  });
  if (!allowed) return json({ error: apiErrors.vouchCheckFailed }, 403);
  if (typeof body?.subjectId !== "string") return json({ error: apiErrors.choosePerson }, 400);
  if (!env.IP_HASH_SALT) return json({ error: apiErrors.saltMissing }, 503);
  const ipHash = await hashIp(clientIp(request), env.IP_HASH_SALT);
  const { error } = await auth.client.rpc("vouch_for", { subject: body.subjectId, ip_hash: ipHash });
  if (error) {
    const reason = vouchRefusal(error);
    if (!reason) reportServerError({ area: "server", step: "save", code: error.code });
    return json({ error: reason ?? copy.directory.failed }, 400);
  }
  return json({ ok: true });
}
