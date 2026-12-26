import { cookies } from "next/headers";
import { createSupabaseServer } from "./http";

// Supabase keeps a browser's session in cookies named sb-<project>-auth-token (split into .0, .1 when long).
const SESSION_COOKIE = /^sb-/;

/**
 * Ends the session on this server and in the browser: here alone ("local"), or wherever the member is signed in ("global"). The
 * sign-in service may refuse or not answer. The browser's session cookies are removed either way, so nobody who has pressed
 * Sign out on a shared phone is still signed in on it.
 */
export async function endSession(scope: "local" | "global"): Promise<void> {
  const supabase = await createSupabaseServer();
  await supabase?.auth.signOut({ scope }).catch(() => undefined);
  const store = await cookies();
  for (const { name } of store.getAll()) if (SESSION_COOKIE.test(name)) store.delete(name);
}
