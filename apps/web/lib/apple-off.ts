import { apiErrors } from "@/content/api";
import { accountReturnPath, type AccountReturn } from "./account-return";
import { AppleProblem, appleSignInAddress, exchangeAppleCode, revokeAppleToken, subjectOf } from "./apple-token";
import { cancelledThere, LOGIN_PATH } from "./auth-callback";
import { reportServerError } from "./diagnostics-server";
import { json } from "./responses";
import { signText, textSigned } from "./signing-key";

// Before an account with Apple connected is deleted, Apple's sign-in is switched off, which Apple asks of every app. That needs a
// fresh token, and we keep none. So the member goes to Apple once more, and comes back with a code that this server trades for a
// token, checks to be about the same Apple account, and switches off. What proves it to the deletion is a short-lived cookie that
// only this server can sign, bound to the member.

export type Jar = {
  get: (name: string) => string | undefined;
  set: (name: string, value: string, options: { path: string; seconds: number }) => void;
  delete: (name: string, path: string) => void;
};
export type AppleOffWorld = {
  session: () => Promise<{ userId: string; appleSubject: string | null } | { error: Response }>;
  jar: Jar;
  /** Signs what the browser carries for us (lib/signing-key.ts). */
  secret: string;
  appleSecret: string;
  returnTo: string;
  now: () => number;
  fetcher?: typeof fetch;
};

export const APPLE_CALLBACK_PATH = "/auth/apple/callback";
const TRIP = { name: "aj_apple_trip", path: APPLE_CALLBACK_PATH, seconds: 10 * 60 } as const;
const PROOF = { name: "aj_apple_off", path: "/api/v1/account", seconds: 10 * 60 } as const;
const PURPOSES = { state: "ajinkyans apple off state v1", nonce: "ajinkyans apple off nonce v1", proof: "ajinkyans apple off proof v1" } as const;
const WHOLE = /^\d{1,15}$/;

/** Starts the trip: the address of Apple's page. The state and nonce are worked out again from the cookie when the member is back. */
export async function startAppleOff(world: AppleOffWorld): Promise<Response> {
  const session = await world.session();
  if ("error" in session) return session.error;
  if (session.appleSubject === null) return json({ error: apiErrors.appleNotConnected }, 409);
  if (!world.secret || !world.appleSecret) return json({ error: apiErrors.appleUnavailable }, 503);
  const trip = crypto.randomUUID();
  const [state, nonce] = await Promise.all([signText(world.secret, PURPOSES.state, `${session.userId}|${trip}`), signText(world.secret, PURPOSES.nonce, `${session.userId}|${trip}`)]);
  world.jar.set(TRIP.name, trip, TRIP);
  return json({ address: appleSignInAddress({ returnTo: world.returnTo, state, nonce }) });
}

async function switchOff(request: Request, { userId, appleSubject }: { userId: string; appleSubject: string | null }, world: AppleOffWorld): Promise<AccountReturn> {
  const query = new URL(request.url).searchParams;
  const trip = world.jar.get(TRIP.name);
  // One trip, one return.
  world.jar.delete(TRIP.name, TRIP.path);
  if (cancelledThere(query)) return "appleStopped";
  const code = query.get("code");
  if (query.has("error") || !code) throw new AppleProblem("provider", { code: query.get("error") ?? undefined });
  if (!trip || !(await textSigned(world.secret, PURPOSES.state, `${userId}|${trip}`, query.get("state") ?? ""))) return "appleNotOff";
  const { idToken, token } = await exchangeAppleCode({ code, secret: world.appleSecret, returnTo: world.returnTo }, world.fetcher);
  const nonce = await signText(world.secret, PURPOSES.nonce, `${userId}|${trip}`);
  const subject = await subjectOf(idToken, { nonce, now: world.now(), fetcher: world.fetcher });
  // Somebody else's Apple account, on a computer two people share: it is theirs, so it is left on.
  if (!appleSubject || subject !== appleSubject) return "appleOther";
  await revokeAppleToken({ token, secret: world.appleSecret }, world.fetcher);
  const until = String(world.now() + PROOF.seconds * 1000);
  world.jar.set(PROOF.name, `${until}.${await signText(world.secret, PURPOSES.proof, `${userId}|${until}`)}`, PROOF);
  return "appleOff";
}

/** The way back from Apple. Whatever happens, the member ends in Settings, which says what did. */
export async function finishAppleOff(request: Request, world: AppleOffWorld): Promise<Response> {
  const go = (path: string) => Response.redirect(new URL(path, request.url));
  const session = await world.session();
  if ("error" in session) return go(LOGIN_PATH);
  if (!world.secret || !world.appleSecret) return go(accountReturnPath("appleNotOff"));
  try {
    return go(accountReturnPath(await switchOff(request, session, world)));
  } catch (error) {
    reportServerError(error instanceof AppleProblem ? { area: "appleOff", step: error.step, status: error.status, code: error.code } : { area: "appleOff", error });
    return go(accountReturnPath("appleNotOff"));
  }
}

/** Whether Apple's sign-in was switched off for this member just now. */
export async function appleWasSwitchedOff(world: Pick<AppleOffWorld, "secret" | "now"> & { jar: Pick<Jar, "get"> }, userId: string): Promise<boolean> {
  const [until = "", signature = "", ...rest] = world.jar.get(PROOF.name)?.split(".") ?? [];
  if (rest.length > 0 || !WHOLE.test(until) || Number(until) <= world.now()) return false;
  return textSigned(world.secret, PURPOSES.proof, `${userId}|${until}`, signature);
}
