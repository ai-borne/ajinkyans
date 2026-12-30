import type { AuthError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { reportServerError } from "./diagnostics-server";
import { SHARE_COOKIE } from "./family-cookie";
import { createSupabaseServer } from "./http";
import { within } from "./sign-out-wait";
import { SERVICE_WAITS_MS, finishLater } from "./unfinished-sign-out";

// Supabase keeps a browser's session in cookies named sb-<project>-auth-token (split into .0, .1 when long).
const SESSION_COOKIE = /^sb-/;

/**
 * Ends the session on this server and in the browser: here alone ("local"), or wherever the member is signed in ("global"). The
 * sign-in service may refuse or not answer. The browser's session cookies are removed either way, and the family link that was open
 * with them, so nobody who has pressed Sign out on a shared phone leaves anything on it. What could not be ended everywhere is
 * finished later (lib/unfinished-sign-out.ts).
 */
export async function endSession(scope: "local" | "global"): Promise<void> {
  const supabase = await createSupabaseServer();
  const asked = supabase ? supabase.auth.signOut({ scope }).then(({ error }) => error) : Promise.resolve(null);
  const failed = await within<AuthError | null | "unanswered">(SERVICE_WAITS_MS, asked, "unanswered").catch(() => "unanswered" as const);
  if (failed && scope === "global") {
    reportServerError({ area: "signOut", step: "request", ...(failed !== "unanswered" && { status: failed.status, code: failed.code }) });
    await finishLater();
  }
  const store = await cookies();
  for (const { name } of store.getAll()) if (SESSION_COOKIE.test(name) || name === SHARE_COOKIE) store.delete(name);
}
