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

import { isAuthRetryableFetchError } from "@supabase/supabase-js";

export type SessionCheck = "network" | "local";

export type SessionIdentity = {
  userId: string;
  email: string | null;
  metadata: Record<string, unknown>;
};

type ClaimsAuth = {
  getClaims: (token?: string) => Promise<{ data: { claims: unknown } | null; error: unknown }>;
};

type UserAuth = {
  getUser: (token?: string) => Promise<{
    data: { user: { id: string; email?: string | null; user_metadata?: unknown } | null };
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

export async function verifySessionIdentity(auth: UserAuth, token?: string): Promise<SessionIdentity | null> {
  const user = (await ask(() => auth.getUser(token)))?.data.user;
  return user ? build(user.id, user.email, user.user_metadata) : null;
}
