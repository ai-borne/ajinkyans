import { cookies } from "next/headers";
import { workerEnv } from "@/lib/env";
import { createSupabaseServer } from "@/lib/http";
import { loginClearanceValid, turnstileCookieName } from "@/lib/turnstile";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const env = workerEnv();
  const cookieStore = await cookies();
  const cleared = await loginClearanceValid(cookieStore.get(turnstileCookieName())?.value, env.TURNSTILE_SECRET ?? "");
  if (!cleared) return Response.redirect(new URL("/login?error=turnstile", url.origin));
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? "/enter";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/enter";
  if (code) {
    const supabase = await createSupabaseServer();
    if (supabase) await supabase.auth.exchangeCodeForSession(code);
  }
  return Response.redirect(new URL(safeNext, url.origin));
}
