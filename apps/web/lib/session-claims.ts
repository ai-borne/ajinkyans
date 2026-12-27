// The one place the server asks "who is signed in?". There are two ways, and the second is for anything that cannot be undone:
//
//  - readSessionIdentity checks the session's signature here, against the project's published signing key (ES256, cached
//    by the auth library for ten minutes). It makes no call to the sign-in service. A session that was revoked still
//    passes until its access token expires (about an hour), so it is only for reads.
//  - verifySessionIdentity asks the sign-in service, so a signed-out or revoked session stops at once.
//
// Both say null for a session that is missing, ended or refused, and throw SessionNotChecked when they could not find out.
// The two must not be mixed up: a phone that hears "signed out" wipes the photographs it still has to send.
//
// Nothing else on the server may call auth.getUser or auth.getClaims (lib/session-check-boundary.test.ts checks that).

import type { SignInProvider } from "@ajinkyans/core";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

export type SessionCheck = "network" | "local";

export type SessionIdentity = {
  userId: string;
  email: string | null;
  metadata: Record<string, unknown>;
};

/** What the sign-in service itself adds: the address Google vouches for, which nothing a member writes can change. */
export type VerifiedIdentity = SessionIdentity & { googleEmail: string | null };

type ClaimsAuth = {
  getClaims: (token?: string) => Promise<{ data: { claims: unknown } | null; error: unknown }>;
};

type UserAuth = {
  getUser: (token?: string) => Promise<{
    data: { user: { id: string; email?: string | null; user_metadata?: unknown; identities?: unknown } | null };
    error: unknown;
  }>;
};

/** The sign-in service was out of reach, busy or broken, so nobody knows whether the member is signed in. */
export class SessionNotChecked extends Error {}

const TOO_MANY_REQUESTS = 429;
const SERVER_FAULT = 500;

function couldNotCheck(error: unknown): boolean {
  if (isAuthRetryableFetchError(error)) return true;
  const { name, status } = isRecord(error) ? error : {};
  return name === "AuthUnknownError" || (typeof status === "number" && (status === TOO_MANY_REQUESTS || status >= SERVER_FAULT));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function build(id: unknown, email: unknown, metadata: unknown): SessionIdentity | null {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  return {
    userId: id,
    email: typeof email === "string" ? email : null,
    metadata: isRecord(metadata) ? metadata : {},
  };
}

const GOOGLE: SignInProvider = "google";
const PLAIN_LETTERS = /^[\x21-\x7e]+$/;

/**
 * The address in the member's Google sign-in, in small letters, if Google says it is verified. Founder rights rest on this one alone:
 * an Apple address can be a hidden one, and is not always verified. Letters outside plain English are refused, as a few turn into an
 * English one when made small.
 */
export function googleEmailOf(identities: unknown): string | null {
  const google = (Array.isArray(identities) ? identities : []).find((one) => isRecord(one) && one.provider === GOOGLE);
  const { email, email_verified: verified } = isRecord(google?.identity_data) ? google.identity_data : {};
  return typeof email === "string" && verified === true && PLAIN_LETTERS.test(email) ? email.toLowerCase() : null;
}

// Only a signed-in member's claims count. The project's anon and service keys are validly signed too, and carry other
// roles and no member id, so they are refused here.
export function identityFromClaims(claims: unknown): SessionIdentity | null {
  if (!isRecord(claims)) return null;
  if (claims.role !== "authenticated" || claims.aud !== "authenticated") return null;
  return build(claims.sub, claims.email, claims.user_metadata);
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

export async function verifySessionIdentity(auth: UserAuth, token?: string): Promise<VerifiedIdentity | null> {
  const user = (await ask(() => auth.getUser(token)))?.data.user;
  const identity = user ? build(user.id, user.email, user.user_metadata) : null;
  return identity && { ...identity, googleEmail: googleEmailOf(user?.identities) };
}
