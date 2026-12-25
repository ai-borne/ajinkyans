import { createClient } from "@supabase/supabase-js";
import { fetchPublicCounts, parsePublicCounts, PUBLIC_FACTS_CACHE_MS, PUBLIC_FACTS_TIMEOUT_MS, type Database } from "@ajinkyans/core";
import { afterResponse, configured, workerEnv } from "./env";
import { sharedFact } from "./public-fact-cache";
import { timedSupabaseFetch } from "./server-timing";
import { cachedFor } from "./timed-cache";

// The one fact the landing page needs, the same for everyone: the counts. They are read with the public anonymous key and
// no one's session. The answer is kept for a few minutes, in this worker and in Cloudflare's cache. Without the keys, or on
// any failure, it is null and is not kept.

// A question that never came back would be kept as one that is still on its way, so it has a time limit.
const limitedFetch: typeof fetch = (input, init) => timedSupabaseFetch(input, { ...init, signal: AbortSignal.timeout(PUBLIC_FACTS_TIMEOUT_MS) });

function publicClient() {
  const env = workerEnv();
  if (!configured(env)) return null;
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { fetch: limitedFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const read = cachedFor(
  PUBLIC_FACTS_CACHE_MS,
  async () => {
    const client = publicClient();
    const answer = client && (await fetchPublicCounts(client));
    if (answer === null) throw new Error("No answer for the public counts");
    return answer;
  },
  { shared: sharedFact("public-counts", (value) => parsePublicCounts([value])), background: afterResponse },
);

export const readPublicCounts = () => read().catch(() => null);
