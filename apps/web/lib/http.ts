import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@ajinkyans/core";
import { configured, workerEnv, type CloudflareEnv } from "./env";

export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "X-Robots-Tag": "noindex, noimageindex, noarchive",
      "Cache-Control": "private, no-store",
    },
  });
}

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

export function createServiceClient(env: CloudflareEnv) {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authedClient(request: Request): Promise<
  | { client: SupabaseClient<Database>; userId: string; email: string | null }
  | { error: Response }
> {
  const env = workerEnv();
  if (!configured(env)) return { error: json({ error: "Supabase is not configured" }, 503) };
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    const client = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return { error: json({ error: "Sign in required" }, 401) };
    return { client, userId: data.user.id, email: data.user.email ?? null };
  }

  const client = await createSupabaseServer();
  if (!client) return { error: json({ error: "Supabase is not configured" }, 503) };
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return { error: json({ error: "Sign in required" }, 401) };
  return { client, userId: data.user.id, email: data.user.email ?? null };
}
