import { createClient } from "@supabase/supabase-js";
import type { Database } from "@ajinkyans/core";
import type { CloudflareEnv } from "./env";
import { timedSupabaseFetch } from "./server-timing";

/** The database as the server itself, past every row rule. In a file of its own because the daily job has no request to read cookies from. */
export function createServiceClient(env: CloudflareEnv) {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    global: { fetch: timedSupabaseFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
