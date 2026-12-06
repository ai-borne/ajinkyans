import { cookies } from "next/headers";
import { apiErrors } from "@/content/api";
import { json, clientIp } from "@/lib/http";
import { workerEnv } from "@/lib/env";
import { signLoginClearance, turnstileCookieName, verifyTurnstile } from "@/lib/turnstile";

export async function POST(request: Request) {
  const env = workerEnv();
  const body = (await request.json().catch(() => null)) as { token?: unknown; action?: unknown } | null;
  if (body?.action !== "login") return json({ error: apiErrors.forbidden }, 403);
  const ok = await verifyTurnstile({
    token: body.token,
    action: "login",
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
