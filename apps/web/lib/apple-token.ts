import type { DiagnosticStep } from "@ajinkyans/core/diagnostics";
import { APPLE_CLIENT_ID } from "./apple-secret";

// Apple's own sign-in service, asked directly for one thing: to switch a member's Apple sign-in off before their account is deleted
// (lib/apple-off.ts). Signing in goes through Supabase, which talks to Apple itself. No token is ever kept or written down.

export const APPLE_ORIGIN = "https://appleid.apple.com";

const TIMEOUT_MS = 10_000;
// How far Apple's clock and ours may differ.
const CLOCK_SECONDS = 60;
const SIGNING = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const SIGNED_WITH = "RS256";

type Fetcher = typeof fetch;

/** What went wrong with Apple: the step, the answer's status and Apple's short code. Never anything that was sent. */
export class AppleProblem extends Error {
  readonly step: DiagnosticStep;
  readonly status: number | undefined;
  readonly code: string | undefined;
  constructor(step: DiagnosticStep, { status, code }: { status?: number; code?: string } = {}) {
    super(step);
    this.step = step;
    this.status = status;
    this.code = code;
  }
}

export function appleSignInAddress({ returnTo, state, nonce }: { returnTo: string; state: string; nonce: string }): string {
  const url = new URL("/auth/authorize", APPLE_ORIGIN);
  url.search = new URLSearchParams({ client_id: APPLE_CLIENT_ID, redirect_uri: returnTo, response_type: "code", state, nonce }).toString();
  return url.href;
}

const field = (value: unknown, name: string): string | undefined => {
  const found: unknown = typeof value === "object" && value !== null ? (value as Record<string, unknown>)[name] : undefined;
  return typeof found === "string" && found !== "" ? found : undefined;
};

async function ask(step: DiagnosticStep, path: string, form: Record<string, string> | null, fetcher: Fetcher): Promise<unknown> {
  const body = form && new URLSearchParams({ client_id: APPLE_CLIENT_ID, ...form });
  const response = await fetcher(new URL(path, APPLE_ORIGIN), {
    ...(body && { method: "POST", body: body.toString(), headers: { "content-type": "application/x-www-form-urlencoded" } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new AppleProblem(step);
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new AppleProblem(step, { status: response.status, code: field(answer, "error") });
  return answer;
}

/** Trades the code Apple sent back, which works once and for five minutes, for a token that can be switched off and one that says whose it is. */
export async function exchangeAppleCode({ code, secret, returnTo }: { code: string; secret: string; returnTo: string }, fetcher: Fetcher = fetch) {
  const answer = await ask("exchange", "/auth/token", { client_secret: secret, code, grant_type: "authorization_code", redirect_uri: returnTo }, fetcher);
  const idToken = field(answer, "id_token");
  const token = field(answer, "refresh_token");
  if (!idToken || !token) throw new AppleProblem("exchange");
  return { idToken, token };
}

/** Switches the member's Apple sign-in to this site off. Apple says yes to one that is off already. */
export async function revokeAppleToken({ token, secret }: { token: string; secret: string }, fetcher: Fetcher = fetch): Promise<void> {
  await ask("revoke", "/auth/revoke", { client_secret: secret, token, token_type_hint: "refresh_token" }, fetcher);
}

const bytes = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

function decoded(part: string | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes(part ?? "")));
    if (typeof value === "object" && value !== null) return value as Record<string, unknown>;
  } catch {
    // Said below, in one way for whatever is wrong with it.
  }
  throw new AppleProblem("token");
}

async function signedByApple(token: string, kid: unknown, fetcher: Fetcher): Promise<boolean> {
  const { keys } = (await ask("token", "/auth/keys", null, fetcher)) as { keys?: (JsonWebKey & { kid?: string })[] };
  const jwk = Array.isArray(keys) ? keys.find((key) => key.kid === kid) : undefined;
  if (!jwk) return false;
  const [header, claims, signature] = token.split(".");
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, SIGNING, false, ["verify"]);
    return await crypto.subtle.verify(SIGNING, key, bytes(signature ?? ""), new TextEncoder().encode(`${header}.${claims}`));
  } catch {
    return false;
  }
}

/** Whose Apple account a token is about, once its signature, issuer, app, times and nonce are all right. Anything else is a problem. */
export async function subjectOf(token: string, { nonce, now, fetcher = fetch }: { nonce: string; now: number; fetcher?: Fetcher }): Promise<string> {
  const parts = token.split(".");
  const header = decoded(parts[0]);
  const { iss, aud, sub, exp, iat, nonce: given } = decoded(parts[1]);
  const seconds = Math.floor(now / 1000);
  const current = typeof exp === "number" && exp > seconds && typeof iat === "number" && iat <= seconds + CLOCK_SECONDS;
  const ours = iss === APPLE_ORIGIN && aud === APPLE_CLIENT_ID && given === nonce && nonce !== "";
  if (parts.length !== 3 || header.alg !== SIGNED_WITH || !current || !ours || typeof sub !== "string" || !sub) throw new AppleProblem("token");
  if (!(await signedByApple(token, header.kid, fetcher))) throw new AppleProblem("token");
  return sub;
}
