import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { configured, workerEnv } from "./env";
import { bearerToken } from "./request-source";
import { json, signInRequired } from "./responses";
import { SessionNotChecked, readSessionIdentity, verifySessionIdentity, type SessionCheck, type SessionIdentity, type VerifiedIdentity } from "./session-claims";
import { sessionCookieOptions } from "./session-cookie";
import { timedSupabaseFetch } from "./server-timing";
import { createServiceClient } from "./service-client";

export { createServiceClient, json };

export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "127.0.0.1"
  );
}

export async function createSupabaseServer() {
  const env = workerEnv();
  if (!configured(env)) return null;
  const cookieStore = await cookies();
  return createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { fetch: timedSupabaseFetch },
    cookieOptions: sessionCookieOptions(env.SITE_URL),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. Middleware refreshes the session.
        }
      },
    },
  });
}

type Auth = Parameters<typeof readSessionIdentity>[0] & Parameters<typeof verifySessionIdentity>[0];

// The fast check knows neither what Google says of the address nor which Apple account is connected.
type Member = SessionIdentity & Partial<Pick<VerifiedIdentity, "googleEmail" | "appleSubject">>;
export type SignedInClient = { client: SupabaseClient<Database>; userId: string; email: string | null; googleEmail: string | null; appleSubject: string | null };

// Who is signed in. The default asks the sign-in service, so a signed-out or revoked session stops at once. A route that
// only reads asks for the fast check by name; it checks the signature here and a revoked session passes until it expires.
// Who is asking, or the answer to give them. Only a session that has really ended is a 401: the phone wipes what it keeps at one.
async function identityFor(auth: Auth, check: SessionCheck = "network", token?: string): Promise<Member | { error: Response }> {
  try {
    const identity = await (check === "local" ? readSessionIdentity(auth, token) : verifySessionIdentity(auth, token));
    return identity ?? { error: signInRequired() };
  } catch (error) {
    if (error instanceof SessionNotChecked) return { error: json({ error: copy.errors.sessionNotChecked }, 503) };
    throw error;
  }
}

export async function authedClient(
  request: Request,
  options: { check?: SessionCheck } = {},
): Promise<SignedInClient | { error: Response }> {
  const env = workerEnv();
  if (!configured(env)) return { error: json({ error: copy.errors.supabaseMissing }, 503) };
  const token = bearerToken(request);
  if (token) {
    const client = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` }, fetch: timedSupabaseFetch },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const identity = await identityFor(client.auth, options.check, token);
    if ("error" in identity) return identity;
    return { client, userId: identity.userId, email: identity.email, googleEmail: identity.googleEmail ?? null, appleSubject: identity.appleSubject ?? null };
  }

  const client = await createSupabaseServer();
  if (!client) return { error: json({ error: copy.errors.supabaseMissing }, 503) };
  const identity = await identityFor(client.auth, options.check);
  if ("error" in identity) return identity;
  return { client, userId: identity.userId, email: identity.email, googleEmail: identity.googleEmail ?? null, appleSubject: identity.appleSubject ?? null };
}
