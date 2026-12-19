import type { CoreClient } from "./queries";

type NamesClient = Pick<CoreClient, "from">;

// The display names of the members asked about, read through the member's own session so the profile rules decide.
// Only ids and names are read, never a school number. Anything that cannot be read is left out, so a screen falls back
// to its own stand-in rather than failing. Used by the bell (a like's liker) and Settings' blocked list.
export async function fetchMemberNames(client: NamesClient, ids: readonly string[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Map();
  try {
    const { data, error } = await client.from("profiles").select("id, username").in("id", wanted);
    if (error || !Array.isArray(data)) return new Map();
    return new Map(data.map((person) => [person.id, person.username] as const));
  } catch {
    return new Map();
  }
}
