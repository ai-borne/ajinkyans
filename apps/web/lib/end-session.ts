import { SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";
import { within } from "@ajinkyans/core/within";
import { combineChunks, stringFromBase64URL } from "@supabase/ssr";
import { cookies } from "next/headers";
import { reportServerError } from "./diagnostics-server";
import { configured, workerEnv } from "./env";
import { SHARE_COOKIE } from "./family-cookie";
import { createSupabaseServer } from "./http";
import { timedSupabaseFetch } from "./server-timing";
import { finishLater } from "./unfinished-sign-out";

// Supabase keeps a browser's session in cookies named sb-<project>-auth-token (split into .0, .1 when long).
const SESSION_COOKIE = /^sb-/;
const SESSION = /^(sb-.+-auth-token)(?:\.0)?$/;
const BASE64 = "base64-";
/** The sign-in service's only answer to a sign-out that it has done. It has nothing in it. */
const SIGNED_OUT = 204;

type Scope = "local" | "global";
type Failure = { status?: number; code?: string };

/** The sign-in that these cookies hold, or null when there is none that can be read. */
async function tokenIn(kept: readonly { name: string; value: string }[]): Promise<string | null> {
  const key = kept.map(({ name }) => SESSION.exec(name)?.[1]).find(Boolean);
  const whole = key && (await combineChunks(key, (name) => kept.find((cookie) => cookie.name === name)?.value));
  try {
    const session = JSON.parse(whole?.startsWith(BASE64) ? stringFromBase64URL(whole.slice(BASE64.length)) : (whole ?? "null")) as { access_token?: unknown } | null;
    return typeof session?.access_token === "string" ? session.access_token : null;
  } catch {
    return null;
  }
}

/** Asks the sign-in service itself and not through its library, which takes other answers for a sign-out too. Null when it is done. */
async function askToEnd(scope: Scope, token: string | null): Promise<Failure | null> {
  const env = workerEnv();
  if (!configured(env)) return null;
  let signedIn = token;
  if (!signedIn) {
    // The library renews a sign-in whose hour is over, which the service would refuse.
    const answer = await (await createSupabaseServer())?.auth.getSession();
    if (answer?.error) return { status: answer.error.status, code: answer.error.code };
    signedIn = answer?.data.session?.access_token ?? null;
  }
  if (!signedIn) return null;
  const { status } = await timedSupabaseFetch(`${env.SUPABASE_URL}/auth/v1/logout?scope=${scope}`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${signedIn}` },
  });
  return status === SIGNED_OUT ? null : { status };
}

/**
 * Ends the session on this server and in the browser: here alone ("local"), or wherever the member is signed in ("global"). `token` is
 * for a phone app, which has its sign-in in the header and not in a cookie. The sign-in service may refuse or not answer. The browser's
 * session cookies are removed either way, and the family link that was open with them, so nobody who has pressed Sign out on a shared
 * phone leaves anything on it. True when the session has ended; what could not be ended everywhere is finished later
 * (lib/unfinished-sign-out.ts).
 */
export async function endSession(scope: Scope, token: string | null = null): Promise<boolean> {
  const leftAt = Date.now();
  const store = await cookies();
  const held = token ?? (await tokenIn(store.getAll()));
  const failed = await within<Failure | null>(SIGN_OUT_WAITS.service, askToEnd(scope, token), {}).catch((): Failure => ({}));
  if (failed && scope === "global") {
    const kept = held !== null && (await finishLater({ token: held, leftAt }));
    reportServerError({ area: "signOut", step: kept ? "request" : "keep", ...failed });
  }
  for (const { name } of store.getAll()) if (SESSION_COOKIE.test(name) || name === SHARE_COOKIE) store.delete(name);
  return failed === null;
}
