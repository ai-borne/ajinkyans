import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database";
import { isHeldStatus } from "./moderation";

// What a card learns about its files: when they last changed, and the master's size in pixels (Phase 1). Also whether
// the photograph is held for review, so a member can be told which of their own photographs others cannot see yet.
// `held` is null when the status could not be read, and a screen marks a card only when it is true.
export type PhotoFileFacts = {
  updated_at: string | null;
  width: number | null;
  height: number | null;
  held: boolean | null;
};
export type WithVersion<T> = T & PhotoFileFacts;

const none: PhotoFileFacts = { updated_at: null, width: null, height: null, held: null };

function wholePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

// The two sizes are saved together or not at all. Anything else is treated as not known, never as a guess.
export function factsFromRow(row: { updated_at?: unknown; width?: unknown; height?: unknown; moderation_status?: unknown }): PhotoFileFacts {
  const sized = wholePositive(row.width) && wholePositive(row.height);
  return {
    updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
    width: sized ? (row.width as number) : null,
    height: sized ? (row.height as number) : null,
    held: isHeldStatus(row.moderation_status),
  };
}

async function readFacts(client: SupabaseClient<Database>, ids: string[]): Promise<Map<string, PhotoFileFacts>> {
  try {
    const { data, error } = await client.from("photos").select("id, updated_at, width, height, moderation_status").in("id", ids);
    if (error || !data) return new Map();
    return new Map(data.map((row) => [row.id, factsFromRow(row)] as const));
  } catch {
    return new Map();
  }
}

// Gives each photograph card the time its row last changed, which is when its files last changed, and the size of its
// master. The image address is versioned by the first and a gallery reserves each photograph's shape from the second.
// The searches that make the cards are left as they are, and this reads the extra columns through the same client, so
// the database's own rules still decide which photographs may be seen. If the read fails the cards come back without a
// version or a size, which only means their addresses are the unversioned ones the server checks every time and their
// tiles use a four to three box. A photograph is never hidden because its facts could not be read.
export async function withPhotoVersions<T extends { id: string }>(
  client: SupabaseClient<Database>,
  photos: readonly T[],
): Promise<WithVersion<T>[]> {
  if (photos.length === 0) return [];
  const facts = await readFacts(client, [...new Set(photos.map((photo) => photo.id))]);
  return photos.map((photo) => ({ ...photo, ...(facts.get(photo.id) ?? none) }));
}
