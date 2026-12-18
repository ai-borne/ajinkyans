import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database";

export type WithVersion<T> = T & { updated_at: string | null };

async function readVersions(client: SupabaseClient<Database>, ids: string[]): Promise<Map<string, string>> {
  try {
    const { data, error } = await client.from("photos").select("id, updated_at").in("id", ids);
    if (error || !data) return new Map();
    return new Map(data.flatMap((row) => (typeof row.updated_at === "string" ? [[row.id, row.updated_at] as const] : [])));
  } catch {
    return new Map();
  }
}

// Gives each photograph card the time its row last changed, which is when its files last changed. The image address
// is versioned by it. The searches that make the cards are left as they are, and this reads the one extra column
// through the same client, so the database's own rules still decide which photographs may be seen. If the read fails
// the cards come back without a version, which only means their addresses are the unversioned ones the server checks
// every time. A photograph is never hidden because its version could not be read.
export async function withPhotoVersions<T extends { id: string }>(
  client: SupabaseClient<Database>,
  photos: readonly T[],
): Promise<WithVersion<T>[]> {
  if (photos.length === 0) return [];
  const versions = await readVersions(client, [...new Set(photos.map((photo) => photo.id))]);
  return photos.map((photo) => ({ ...photo, updated_at: versions.get(photo.id) ?? null }));
}
