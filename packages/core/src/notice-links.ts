import type { CoreClient } from "./queries";

// What the bell needs besides the notices themselves: the names of the members they name (a like's liker), and which of
// their photographs the member can still open. `openable` is null when that could not be read, so the screen keeps the
// links rather than hiding every one.
export type NoticeLinks = { names: Map<string, string>; openable: Set<string> | null };

type NoticeRefs = { actor_id: string | null; photo_id: string | null };

// Both reads go through the member's own session, so the database's rules decide: a removed or held photograph the
// member may not see simply does not come back. Only ids are sent.
export async function fetchNoticeLinks(client: CoreClient, rows: readonly NoticeRefs[]): Promise<NoticeLinks> {
  const actors = distinct(rows.map((row) => row.actor_id));
  const photos = distinct(rows.map((row) => row.photo_id));
  const [names, openable] = await Promise.all([readNames(client, actors), readOpenable(client, photos)]);
  return { names, openable };
}

function distinct(ids: readonly (string | null)[]): string[] {
  return [...new Set(ids.filter((id): id is string => id != null))];
}

async function readNames(client: CoreClient, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  try {
    const { data, error } = await client.from("profiles").select("id, username").in("id", ids);
    if (error || !data) return new Map();
    return new Map(data.map((person) => [person.id, person.username] as const));
  } catch {
    return new Map();
  }
}

async function readOpenable(client: CoreClient, ids: string[]): Promise<Set<string> | null> {
  if (ids.length === 0) return new Set();
  try {
    const { data, error } = await client.from("photos").select("id").in("id", ids);
    if (error || !data) return null;
    return new Set(data.map((photo) => photo.id));
  } catch {
    return null;
  }
}
