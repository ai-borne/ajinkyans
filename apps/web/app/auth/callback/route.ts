import { cookies } from "next/headers";
import { callbackNext, callbackTarget } from "@/lib/auth-callback";
import { reportServerError } from "@/lib/diagnostics-server";
import { workerEnv } from "@/lib/env";
import { createSupabaseServer } from "@/lib/http";
import type { MemberViewer } from "@/lib/member-route";
import { loginClearanceValid, turnstileCookieName } from "@/lib/turnstile";
import { loadViewer } from "@/lib/viewer";

// Google says this of a member who pressed Cancel there.
const CANCELLED = "access_denied";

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
      if (error) reportServerError({ area: "signIn", step: "exchange", status: error.status, code: error.code });
      else {
        viewer = await loadViewer(supabase).catch((problem: unknown) => {
          reportServerError({ area: "signIn", step: "viewer", error: problem });
          return null;
        });
      }
    }
  } else if (url.searchParams.has("error") && url.searchParams.get("error") !== CANCELLED) {
    reportServerError({ area: "signIn", step: "provider", code: url.searchParams.get("error_code") ?? undefined });
  }
  return Response.redirect(new URL(callbackTarget(next, viewer), url.origin));
}
