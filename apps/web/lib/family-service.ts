import type { Database } from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured, workerEnv } from "./env";
import { createServiceClient } from "./http";

// The server's own client for family links (the whole-archive link and the batch links), and the secret their tokens are
// derived with. No member's session can read a family link; only this client can, and only by a token's hash.
export type FamilyDb = SupabaseClient<Database>;

export function familyService(): FamilyDb | null {
  const env = workerEnv();
  if (!configured(env) || !env.SUPABASE_SERVICE_ROLE_KEY || !env.GLANCE_TOKEN_SECRET) return null;
  return createServiceClient(env);
}

export function familySecret(): string | null {
  const secret = workerEnv().GLANCE_TOKEN_SECRET;
  return secret ? secret : null;
}
