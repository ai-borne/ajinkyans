import { createClient } from "@supabase/supabase-js";
import { fetchPublicCounts, parsePublicCounts, PUBLIC_FACTS_CACHE_MS, PUBLIC_FACTS_TIMEOUT_MS, type Database } from "@ajinkyans/core";
import { afterResponse, configured, workerEnv } from "./env";
import { sharedFact, type PublicFact } from "./public-fact-cache";
import { timedSupabaseFetch } from "./server-timing";
import { cachedFor } from "./timed-cache";

// The two facts the landing page needs, both the same for everyone: the counts, and whether vouching is on. They are read
// with the public anonymous key and no one's session. Each answer is kept for a few minutes, in this worker and in
// Cloudflare's cache. Without the keys, or on any failure, the answer is null and is not kept.
type Client = ReturnType<typeof publicClient>;

// A question that never came back would be kept as one that is still on its way, so each has a time limit.
const limitedFetch: typeof fetch = (input, init) => timedSupabaseFetch(input, { ...init, signal: AbortSignal.timeout(PUBLIC_FACTS_TIMEOUT_MS) });

function publicClient() {
  const env = workerEnv();
  if (!configured(env)) return null;
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { fetch: limitedFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function publicFact<T>(name: PublicFact, parse: (value: unknown) => T | null, ask: (client: NonNullable<Client>) => Promise<T | null>) {
  const read = cachedFor<T>(
    PUBLIC_FACTS_CACHE_MS,
    async () => {
      const client = publicClient();
      const answer = client && (await ask(client));
      if (answer === null) throw new Error(`No answer for ${name}`);
      return answer;
    },
    { shared: sharedFact(name, parse), background: afterResponse },
  );
  return (): Promise<T | null> => read().catch(() => null);
}

const parseFlag = (value: unknown) => (typeof value === "boolean" ? value : null);

export const readPublicCounts = publicFact("public-counts", (value) => parsePublicCounts([value]), (client) => fetchPublicCounts(client));

export const readVouchingFlag = publicFact("vouching-enabled", parseFlag, async (client) => {
  const { data, error } = await client.rpc("vouching_enabled");
  return error ? null : parseFlag(data);
});
