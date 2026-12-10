import type { ModerationDecision } from "@ajinkyans/core";
import type { CloudflareEnv } from "./env";
import { createServiceClient } from "./http";

export async function markPhotoModeration(env: CloudflareEnv, photoId: string, status: ModerationDecision) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("moderation");
  const client = createServiceClient(env);
  const { error } = await client
    .from("photos")
    .update({ moderation_status: status })
    .eq("id", photoId)
    .eq("moderation_status", "pending");
  if (error) throw new Error("moderation");
}
