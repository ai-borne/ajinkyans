// The one place the server asks "who is signed in?". There are two ways, and the second is for anything that cannot be undone:
//
//  - readSessionIdentity checks the session's signature here, against the project's published signing key (ES256, cached
//    by the auth library for ten minutes). It makes no call to the sign-in service. A session that has ended still
//    passes here until its access token expires, so it is only for reads, and those are refused by the database, which looks for
//    the open session itself (packages/core/src/database-refusals.ts).
//  - verifySessionIdentity asks the sign-in service, so a signed-out or revoked session stops at once.
//
// Both say null for a session that is missing, ended or refused, and throw SessionNotChecked when they could not find out.
// The two must not be mixed up: a phone that hears "signed out" wipes the photographs it still has to send.
//
// Nothing else on the server may call auth.getUser or auth.getClaims (lib/session-check-boundary.test.ts checks that).

import { SIGN_IN_PROVIDERS, type SignInProvider } from "@ajinkyans/core";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

export type SessionCheck = "network" | "local";

export type SessionIdentity = {
  userId: string;
  email: string | null;
  metadata: Record<string, unknown>;
  /** The ways this member can sign in, as their session last knew them. */
  signIns: SignInProvider[];
};

/**
 * What the sign-in service itself adds, which nothing a member writes can change: the address Google vouches for, and which Apple
 * account is connected, by Apple's own id for it.
 */
export type VerifiedIdentity = SessionIdentity & { googleEmail: string | null; appleSubject: string | null };

type ClaimsAuth = {
  getClaims: (token?: string, options?: { allowExpired?: boolean }) => Promise<{ data: { claims: unknown } | null; error: unknown }>;
};

type UserAuth = {
  getUser: (token?: string) => Promise<{
    data: { user: { id: string; email?: string | null; user_metadata?: unknown; app_metadata?: unknown; identities?: unknown } | null };
    error: unknown;
  }>;
};

/** The sign-in service was out of reach, busy or broken, so nobody knows whether the member is signed in. */
export class SessionNotChecked extends Error {}

const TOO_MANY_REQUESTS = 429;
const SERVER_FAULT = 500;

export function couldNotCheck(error: unknown): boolean {
  if (isAuthRetryableFetchError(error)) return true;
  const { name, status } = isRecord(error) ? error : {};
  return name === "AuthUnknownError" || (typeof status === "number" && (status === TOO_MANY_REQUESTS || status >= SERVER_FAULT));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function signInsOf(service: unknown): SignInProvider[] {
  const names = isRecord(service) && Array.isArray(service.providers) ? service.providers : [];
  return SIGN_IN_PROVIDERS.filter((provider) => names.includes(provider));
}

function build(id: unknown, email: unknown, metadata: unknown, service: unknown): SessionIdentity | null {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  return {
    userId: id,
    email: typeof email === "string" ? email : null,
    metadata: isRecord(metadata) ? metadata : {},
    signIns: signInsOf(service),
  };
}

function signInWith(provider: SignInProvider, identities: unknown): Record<string, unknown> | undefined {
  return (Array.isArray(identities) ? identities : []).find((one) => isRecord(one) && one.provider === provider);
}

const PLAIN_LETTERS = /^[\x21-\x7e]+$/;

/**
 * The address in the member's Google sign-in, in small letters, if Google says it is verified. Founder rights rest on this one alone:
 * an Apple address can be a hidden one, and is not always verified. Letters outside plain English are refused, as a few turn into an
 * English one when made small.
 */
export function googleEmailOf(identities: unknown): string | null {
  const google = signInWith("google", identities);
  const { email, email_verified: verified } = isRecord(google?.identity_data) ? google.identity_data : {};
  return typeof email === "string" && verified === true && PLAIN_LETTERS.test(email) ? email.toLowerCase() : null;
}

/** Apple's own id for the Apple account that is connected, or null when none is. */
export function appleSubjectOf(identities: unknown): string | null {
  const apple = signInWith("apple", identities);
  const subject = isRecord(apple?.identity_data) ? apple.identity_data.sub : undefined;
  // One without its id still counts as connected: nobody matches the empty one.
  return apple ? (typeof subject === "string" ? subject : "") : null;
}

// Only a signed-in member's claims count. The project's anon and service keys are validly signed too, and carry other
// roles and no member id, so they are refused here.
export function identityFromClaims(claims: unknown): SessionIdentity | null {
  if (!isRecord(claims)) return null;
  if (claims.role !== "authenticated" || claims.aud !== "authenticated") return null;
  return build(claims.sub, claims.email, claims.user_metadata, claims.app_metadata);
}

/** Asks one of the two ways. Whatever goes wrong means signed out, a cookie that cannot be read included, unless nobody could say. */
async function ask<Answer extends { error: unknown }>(question: () => Promise<Answer>): Promise<Answer | null> {
  const answer = await question().catch((error: unknown) => ({ error }) as Answer);
  if (couldNotCheck(answer.error)) throw new SessionNotChecked();
  return answer.error ? null : answer;
}

export async function readSessionIdentity(auth: ClaimsAuth, token?: string): Promise<SessionIdentity | null> {
  const answer = await ask(() => auth.getClaims(token));
  return answer?.data ? identityFromClaims(answer.data.claims) : null;
}

/** Whose sign-in a token is, which one, and when the token was given. */
export type SignIn = { memberId: string; signInId: string; givenAt: number };

/**
 * For ending a sign-in only, never for letting anybody in: a token whose hour is over is read too. What it says still counts, since only the
 * sign-in service can have signed it.
 */
export async function readSignIn(auth: ClaimsAuth, token: string): Promise<SignIn | null> {
  const claims = (await ask(() => auth.getClaims(token, { allowExpired: true })))?.data?.claims;
  const member = identityFromClaims(claims);
  if (!member || !isRecord(claims)) return null;
  const { session_id: signInId, iat } = claims;
  if (typeof signInId !== "string" || !UUID.test(signInId) || typeof iat !== "number") return null;
  return { memberId: member.userId, signInId, givenAt: iat * 1000 };
}

export async function verifySessionIdentity(auth: UserAuth, token?: string): Promise<VerifiedIdentity | null> {
  const user = (await ask(() => auth.getUser(token)))?.data.user;
  const identity = user ? build(user.id, user.email, user.user_metadata, user.app_metadata) : null;
  return identity && { ...identity, googleEmail: googleEmailOf(user?.identities), appleSubject: appleSubjectOf(user?.identities) };
}
