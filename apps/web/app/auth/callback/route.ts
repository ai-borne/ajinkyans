import { cookies } from "next/headers";
import { LOGIN_FAILED_PATH, LOGIN_PATH, callbackNext, callbackTarget, cancelledThere } from "@/lib/auth-callback";
import { reportServerError } from "@/lib/diagnostics-server";
import { workerEnv } from "@/lib/env";
import { createSupabaseServer } from "@/lib/http";
import type { MemberViewer } from "@/lib/member-route";
import { loginClearanceValid, turnstileCookieName } from "@/lib/turnstile";
import { finishSignOut, forgetUnfinishedSignOut, signOutIsUnfinished } from "@/lib/unfinished-sign-out";
import { loadViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const env = workerEnv();
  const cookieStore = await cookies();
  const cleared = await loginClearanceValid(cookieStore.get(turnstileCookieName())?.value, env.TURNSTILE_SECRET ?? "");
  // One check, one sign-in.
  cookieStore.delete(turnstileCookieName());
  if (!cleared) return Response.redirect(new URL("/login?error=turnstile", url.origin));
  const code = url.searchParams.get("code");
  const next = callbackNext(url.searchParams.get("next"));
  const failed = () => Response.redirect(new URL(LOGIN_FAILED_PATH, url.origin));
  let viewer: MemberViewer | null = null;
  if (code) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      // What is left of an earlier sign-out comes first, so that it cannot end the session that begins here.
      if (await signOutIsUnfinished()) await finishSignOut().catch(() => false);
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      // The same client now holds the new session, so one read says where this member goes. If it fails for any reason,
      // the member is sent to the entry alias, which decides again.
      if (error) {
        reportServerError({ area: "signIn", step: "exchange", status: error.status, code: error.code });
        return failed();
      }
      await forgetUnfinishedSignOut();
      viewer = await loadViewer(supabase).catch((problem: unknown) => {
        reportServerError({ area: "signIn", step: "viewer", error: problem });
        return null;
      });
    }
  } else if (cancelledThere(url.searchParams)) {
    return Response.redirect(new URL(LOGIN_PATH, url.origin));
  } else if (url.searchParams.has("error")) {
    reportServerError({ area: "signIn", step: "provider", code: url.searchParams.get("error_code") ?? undefined });
    return failed();
  }
  return Response.redirect(new URL(callbackTarget(next, viewer), url.origin));
}
