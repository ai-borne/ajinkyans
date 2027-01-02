import { UNFINISHED_SIGN_OUT_DAYS } from "@ajinkyans/core";
import { combineChunks, stringFromBase64URL } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { workerEnv } from "./env";
import { openSealed, seal } from "./sealed-text";
import { timedSupabaseFetch } from "./server-timing";
import { couldNotCheck } from "./session-claims";
import { sessionCookieOptions } from "./session-cookie";
import { within } from "./sign-out-wait";

// A sign-out that the sign-in service could not be told of. The device has forgotten the session by then, so what is needed to end it
// elsewhere is kept in one cookie, sealed: neither a script nor whoever has the phone next can read it, and this server uses it for
// nothing but ending that session. It is tried again when the app is next opened (view-models/use-unfinished-sign-out.ts).

export const UNFINISHED_COOKIE = "aj_sign_out";
const PURPOSE = "ajinkyans unfinished sign-out v1";
const KEPT_SECONDS = UNFINISHED_SIGN_OUT_DAYS * 24 * 60 * 60;
/** The longest a member waits for the sign-in service. */
export const SERVICE_WAITS_MS = 5000;

const SESSION = /^(sb-.+-auth-token)(?:\.0)?$/;
const BASE64 = "base64-";

/** What renews the session in these cookies, or null when they hold none that can be read. */
async function refreshTokenIn(kept: readonly { name: string; value: string }[]): Promise<string | null> {
  const key = kept.map(({ name }) => SESSION.exec(name)?.[1]).find(Boolean);
  const whole = key && (await combineChunks(key, (name) => kept.find((cookie) => cookie.name === name)?.value));
  try {
    const session = JSON.parse(whole?.startsWith(BASE64) ? stringFromBase64URL(whole.slice(BASE64.length)) : (whole ?? "null")) as { refresh_token?: unknown } | null;
    return typeof session?.refresh_token === "string" ? session.refresh_token : null;
  } catch {
    return null;
  }
}

async function keep(refreshToken: string): Promise<void> {
  const env = workerEnv();
  const options = { ...sessionCookieOptions(env.SITE_URL), httpOnly: true, sameSite: "lax", path: "/", maxAge: KEPT_SECONDS } as const;
  (await cookies()).set(UNFINISHED_COOKIE, await seal(env.SUPABASE_SERVICE_ROLE_KEY, PURPOSE, refreshToken), options);
}

/** Before the session's cookies go: keeps what will end it later. */
export async function finishLater(): Promise<void> {
  const refreshToken = await refreshTokenIn((await cookies()).getAll());
  if (refreshToken) await keep(refreshToken);
}

export const signOutIsUnfinished = async (): Promise<boolean> => (await cookies()).get(UNFINISHED_COOKIE) !== undefined;

/** Somebody has signed in since. What was kept must never end their new session. */
export const forgetUnfinishedSignOut = async (): Promise<void> => void (await cookies()).delete(UNFINISHED_COOKIE);

/**
 * Ends the session that was kept, wherever the member is still signed in with it or beside it. True when nothing is left to do, also when
 * the service no longer knows it. The client here keeps nothing, so nobody is signed in on the way.
 */
export async function finishSignOut(): Promise<boolean> {
  const env = workerEnv();
  const refreshToken = await openSealed(env.SUPABASE_SERVICE_ROLE_KEY, PURPOSE, (await cookies()).get(UNFINISHED_COOKIE)?.value);
  if (refreshToken && !(await within(SERVICE_WAITS_MS, endKept(env, refreshToken), false))) return false;
  await forgetUnfinishedSignOut();
  return true;
}

async function endKept(env: ReturnType<typeof workerEnv>, refreshToken: string): Promise<boolean> {
  const { auth } = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { global: { fetch: timedSupabaseFetch }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) return !couldNotCheck(error);
  // The old one works no more, so the next try goes on from this one.
  await keep(data.session.refresh_token);
  return !(await auth.signOut({ scope: "global" })).error;
}
