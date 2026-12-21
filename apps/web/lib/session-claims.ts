// The one place the server asks "who is signed in?". There are two ways, and the second is for anything that cannot be undone:
//
//  - readSessionIdentity checks the session's signature here, against the project's published signing key (ES256, cached
//    by the auth library for ten minutes). It makes no call to the sign-in service. A session that was revoked still
//    passes until its access token expires (about an hour), so it is only for reads.
//  - verifySessionIdentity asks the sign-in service, so a signed-out or revoked session stops at once.
//
// Nothing else on the server may call auth.getUser or auth.getClaims (lib/session-check-boundary.test.ts checks that).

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

// Any error, empty answer or exception means signed out.
export async function readSessionIdentity(auth: ClaimsAuth, token?: string): Promise<SessionIdentity | null> {
  try {
    const { data, error } = await auth.getClaims(token);
    if (error || !data) return null;
    return identityFromClaims(data.claims);
  } catch {
    return null;
  }
}

export async function verifySessionIdentity(auth: UserAuth, token?: string): Promise<SessionIdentity | null> {
  try {
    const { data, error } = await auth.getUser(token);
    if (error || !data.user) return null;
    return build(data.user.id, data.user.email, data.user.user_metadata);
  } catch {
    return null;
  }
}
