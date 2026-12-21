import { cookies } from "next/headers";
import { callbackNext, callbackTarget } from "@/lib/auth-callback";
import { workerEnv } from "@/lib/env";
import { createSupabaseServer } from "@/lib/http";
import type { MemberViewer } from "@/lib/member-route";
import { loginClearanceValid, turnstileCookieName } from "@/lib/turnstile";
import { loadViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const env = workerEnv();
  const cookieStore = await cookies();
  const cleared = await loginClearanceValid(cookieStore.get(turnstileCookieName())?.value, env.TURNSTILE_SECRET ?? "");
  if (!cleared) return Response.redirect(new URL("/login?error=turnstile", url.origin));
  const code = url.searchParams.get("code");
  const next = callbackNext(url.searchParams.get("next"));
  let viewer: MemberViewer | null = null;
  if (code) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      // The same client now holds the new session, so one read says where this member goes. If it fails for any reason,
      // the member is sent to the entry alias, which decides again.
      if (!error) viewer = await loadViewer(supabase).catch(() => null);
    }
  }
  return Response.redirect(new URL(callbackTarget(next, viewer), url.origin));
}
