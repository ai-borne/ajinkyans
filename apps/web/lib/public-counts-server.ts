import { createClient } from "@supabase/supabase-js";
import { fetchPublicCounts, PUBLIC_COUNTS_CACHE_MS, type Database } from "@ajinkyans/core";
import { configured, workerEnv } from "./env";
import { timedSupabaseFetch } from "./server-timing";
import { cachedFor } from "./timed-cache";

// The landing page's counts, read on the server. It uses the public anonymous key with no visitor's session, since
// public_counts() is granted to anon and gives back two whole numbers and nothing about anyone. The answer is kept
// for a short while in this worker. Without the keys, or on any failure, the answer is null and the page shows no figure.
async function askDatabase() {
  const env = workerEnv();
  if (!configured(env)) return null;
  try {
    const client = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { fetch: timedSupabaseFetch },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return await fetchPublicCounts(client);
  } catch {
    return null;
  }
}

export const readPublicCounts = cachedFor(PUBLIC_COUNTS_CACHE_MS, askDatabase);
