import type { FamilyDb } from "./family-service";

export type GlanceRow = { token_hash: string; created_by: string; rotated_at: string | null; expires_at: string };

// The whole-archive family link's one row, only while it has not ended. Since Phase 11 nothing can make or replace it;
// it works until its expires_at (72 hours after the Phase 11 migration was applied), as glance_photos does.
export async function readGlanceRow(service: Pick<FamilyDb, "from">, now: Date): Promise<GlanceRow | null> {
  const { data, error } = await service
    .from("archive_glance")
    .select("token_hash, created_by, rotated_at, expires_at")
    .eq("id", 1)
    .gt("expires_at", now.toISOString())
    .maybeSingle();
  if (error || !data) return null;
  return data;
}
