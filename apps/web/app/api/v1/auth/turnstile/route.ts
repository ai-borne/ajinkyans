import { loginCheckSchema } from "@ajinkyans/core";
import { cookies } from "next/headers";
import { apiErrors } from "@/content/api";
import { json, clientIp } from "@/lib/http";
import { workerEnv } from "@/lib/env";
import { readJson } from "@/lib/limited-body";
import { signLoginClearance, turnstileCookieName, verifyTurnstile } from "@/lib/turnstile";

export async function POST(request: Request) {
  const env = workerEnv();
  const body = await readJson(request, loginCheckSchema);
  if (!body.ok) return json({ error: apiErrors.forbidden }, body.status);
  const ok = await verifyTurnstile({
    token: body.data.token,
    action: body.data.action,
    secret: env.TURNSTILE_SECRET ?? "",
    hostnames: env.TURNSTILE_HOSTNAMES ?? "",
    remoteIp: clientIp(request),
  });
  if (!ok) return json({ error: apiErrors.forbidden }, 403);
  const cookieStore = await cookies();
  cookieStore.set(turnstileCookieName(), await signLoginClearance(env.TURNSTILE_SECRET), {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return json({ ok: true });
}
