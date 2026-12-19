import type { CloudflareEnv } from "./env";
import { createServiceClient } from "./http";
import type { TagEmailClient } from "./tags";

// The tag email functions run only for the service role, so no member's session can see who is emailed, or who has
// blocked them. Without the server key there is no client: the notices stay waiting and no email goes.
export function tagEmailService(env: CloudflareEnv): TagEmailClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createServiceClient(env);
}
