import type { PhotoCard } from "@ajinkyans/core";

// What the family link's list sends to a browser with no member session: names only. The uploader's school number and
// member id are blanked on the server, so they never leave it; the grid, the viewer and paging need neither.
export function familyCards<T extends PhotoCard>(cards: readonly T[]): T[] {
  return cards.map((card) => ({ ...card, uploader_school_number: "", uploader_id: "" }));
}
