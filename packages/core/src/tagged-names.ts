import type { CoreClient } from "./queries";

// The names tagged on each photograph, in name order, as the archive's search gives them: its tags, then the tagged
// members' names, both read through the member's own session. Me and the photograph's own page use it. If either read
// fails there are no names; a photograph is never hidden because its tags could not be read.
export async function fetchTaggedNames(client: CoreClient, photoIds: readonly string[]): Promise<Map<string, string[]>> {
  if (photoIds.length === 0) return new Map();
  try {
    const { data: tags, error } = await client.from("photo_tags").select("photo_id, school_number").in("photo_id", [...photoIds]);
    if (error || !tags || tags.length === 0) return new Map();
    const numbers = [...new Set(tags.map((tag) => tag.school_number))];
    const { data: people, error: peopleError } = await client.from("profiles").select("school_number, username").in("school_number", numbers);
    if (peopleError || !people) return new Map();
    const nameOf = new Map(people.map((person) => [person.school_number, person.username] as const));
    const names = new Map<string, string[]>();
    for (const tag of tags) {
      const name = nameOf.get(tag.school_number);
      if (name !== undefined) names.set(tag.photo_id, [...(names.get(tag.photo_id) ?? []), name]);
    }
    for (const list of names.values()) list.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return names;
  } catch {
    return new Map();
  }
}
