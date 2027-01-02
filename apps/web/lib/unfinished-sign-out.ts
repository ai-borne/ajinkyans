import { UNFINISHED_SIGN_OUTS, UNFINISHED_SIGN_OUT_DAYS } from "@ajinkyans/core";
import { SIGN_OUT_WAITS, UNFINISHED_COOKIE, type SignOutOutcome } from "@ajinkyans/core/sign-out";
import { within } from "@ajinkyans/core/within";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { reportServerError } from "./diagnostics-server";
import { workerEnv, type CloudflareEnv } from "./env";
import { openSealed, seal } from "./sealed-text";
import { timedSupabaseFetch } from "./server-timing";
import { createServiceClient } from "./service-client";
import { readSignIn } from "./session-claims";
import { sessionCookieOptions } from "./session-cookie";

// A sign-out that the sign-in service did not confirm. The device has forgotten the session by then, so what is needed to finish it is kept
// in a cookie: the member's sign-in, which that service signed itself, and when they pressed Sign out. It is sealed, so that neither a
// script nor whoever has the phone next can read it. Finishing ends every sign-in of that member that began before that time, on every
// device, and nothing else: whoever has signed in since, the same member too, is not touched, however often the cookie is used. It is tried
// again each time the app is opened (view-models/use-unfinished-sign-out.ts), and stays until those sign-ins are really gone.

// Members can sign out on one phone one after the other, and each of them may be left unfinished.
const NAMES = Array.from({ length: UNFINISHED_SIGN_OUTS }, (_, place) => (place === 0 ? UNFINISHED_COOKIE : `${UNFINISHED_COOKIE}_${place}`));
const PURPOSE = "ajinkyans unfinished sign-out v2";
const KEPT_SECONDS = UNFINISHED_SIGN_OUT_DAYS * 24 * 60 * 60;
/** The most a browser keeps in one cookie, its name included. */
const COOKIE_MOST = 4096;

type SignOut = { token: string; leftAt: number };

/** What was sealed, or null when it was changed, is something else, or its days are over. */
async function open(env: CloudflareEnv, sealed: string | undefined): Promise<SignOut | null> {
  const text = await openSealed(env.SUPABASE_SERVICE_ROLE_KEY, PURPOSE, sealed);
  if (text === null) return null;
  const signOut = JSON.parse(text) as SignOut;
  return Date.now() - signOut.leftAt < KEPT_SECONDS * 1000 ? signOut : null;
}

/** A free place, or the one that has waited longest. */
async function placeFor(env: CloudflareEnv): Promise<{ name: string; free: boolean }> {
  const store = await cookies();
  const free = NAMES.find((name) => !store.get(name));
  if (free) return { name: free, free: true };
  const since = await Promise.all(NAMES.map(async (name) => ({ name, leftAt: (await open(env, store.get(name)?.value))?.leftAt ?? 0 })));
  return { name: since.reduce((oldest, one) => (one.leftAt < oldest.leftAt ? one : oldest)).name, free: false };
}

/** Keeps what will finish this sign-out later. False when it, or an older one that made way for it, is lost. */
export async function finishLater(signOut: SignOut): Promise<boolean> {
  const env = workerEnv();
  const sealed = await seal(env.SUPABASE_SERVICE_ROLE_KEY, PURPOSE, JSON.stringify(signOut));
  const { name, free } = await placeFor(env);
  if (name.length + sealed.length > COOKIE_MOST) return false;
  (await cookies()).set(name, sealed, { ...sessionCookieOptions(env.SITE_URL), httpOnly: true, sameSite: "lax", path: "/", maxAge: KEPT_SECONDS });
  return free;
}

type Outcome = Exclude<SignOutOutcome, "none">;
/** One that is still to do comes before one that can never be done, and all are finished only when each of them is. */
const together = (outcomes: readonly Outcome[]): SignOutOutcome => (["unfinished", "lost", "finished"] as const).find((outcome) => outcomes.includes(outcome)) ?? "none";

/** What is kept here before anybody tries to finish it. "lost": all that is left cannot be opened, and only waits to be thrown away. */
export type KeptSignOut = Exclude<SignOutOutcome, "finished">;
export async function keptSignOut(): Promise<KeptSignOut> {
  const store = await cookies();
  const sealed = NAMES.flatMap((name) => store.get(name) ?? []);
  if (sealed.length === 0) return "none";
  const opened = await Promise.all(sealed.map(({ value }) => open(workerEnv(), value)));
  return opened.some(Boolean) ? "unfinished" : "lost";
}

/** Tries to finish every sign-out that is kept here. What is done goes, and so does what cannot be opened: changed, of another version, or out of its days. */
export async function finishSignOut(): Promise<SignOutOutcome> {
  const env = workerEnv();
  const store = await cookies();
  const outcomes = await Promise.all(
    NAMES.filter((name) => store.get(name)).map(async (name): Promise<Outcome> => {
      const signOut = await open(env, store.get(name)?.value);
      // Out of reach or out of time: nobody knows, so it stays.
      if (signOut && !(await within(SIGN_OUT_WAITS.service, endSignIns(env, signOut), false).catch(() => false))) return "unfinished";
      store.delete(name);
      return signOut ? "finished" : "lost";
    }),
  );
  return together(outcomes);
}

/** Whether the member's sign-ins from before that time are gone. Whose they are is what the sign-in service signed, never what a browser says. */
async function endSignIns(env: CloudflareEnv, { token, leftAt }: SignOut): Promise<boolean> {
  const { auth } = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { global: { fetch: timedSupabaseFetch }, auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = await readSignIn(auth, token);
  if (!signIn) return false;
  const { data, error, status } = await createServiceClient(env).rpc("end_sign_ins", {
    p_member: signIn.memberId,
    p_sign_in: signIn.signInId,
    p_given_at: new Date(signIn.givenAt).toISOString(),
    p_left_at: new Date(leftAt).toISOString(),
  });
  if (data === true) return true;
  reportServerError({ area: "signOut", step: "finish", status, code: error?.code });
  return false;
}
