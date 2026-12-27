import { accountReturnPath, type AccountReturn } from "@/lib/account-return";
import { cancelledThere, LOGIN_FAILED_PATH, LOGIN_PATH } from "@/lib/auth-callback";
import { reportServerError } from "@/lib/diagnostics-server";
import { endSession } from "@/lib/end-session";
import { authedClient, createSupabaseServer } from "@/lib/http";

// What the sign-in service says when the Google or Apple account already opens another account here.
const TAKEN = "identity_already_exists";

// Where a signed-in member comes back who is connecting a second sign-in (view-models/use-connect-sign-in.ts). Unlike the sign-in
// callback it can sign nobody in: only the member who left may come back, and if anyone else would, nobody is signed in at all.
export async function GET(request: Request) {
  const { searchParams: query } = new URL(request.url);
  const go = (path: string) => Response.redirect(new URL(path, request.url));
  const back = (how?: AccountReturn) => go(accountReturnPath(how));
  const member = await authedClient(request);
  if ("error" in member) return go(LOGIN_PATH);
  if (cancelledThere(query)) return back();
  if (query.get("error_code") === TAKEN) return back("taken");
  const code = query.get("code");
  if (query.has("error") || !code) {
    reportServerError({ area: "connect", step: "provider", code: query.get("error_code") ?? undefined });
    return back("notConnected");
  }
  const supabase = await createSupabaseServer();
  const answer = await supabase?.auth.exchangeCodeForSession(code);
  if (!answer || answer.error) {
    reportServerError({ area: "connect", step: "exchange", status: answer?.error?.status, code: answer?.error?.code });
    return back("notConnected");
  }
  if (answer.data.user.id !== member.userId) {
    await endSession("local");
    reportServerError({ area: "connect", step: "viewer" });
    return go(LOGIN_FAILED_PATH);
  }
  return back("connected");
}
