import type { PhotoCard, SharedPhotoCard } from "@ajinkyans/core";

// What the family link's list sends to a browser with no member session: names only. The uploader's school number and
// member id are blanked on the server, so they never leave it; the grid, the viewer and paging need neither.
export function familyCards<T extends PhotoCard>(cards: readonly T[]): T[] {
  return cards.map((card) => ({ ...card, uploader_school_number: "", uploader_id: "" }));
}

// What a batch family link's list sends (Phase 11): the photograph's own facts and nothing about any member. The uploader's
// name and the tagged names are blanked as well, so a family visitor sees no other member's details at all.
export function sharedCards<T extends SharedPhotoCard>(cards: readonly T[]): (T & Pick<PhotoCard, "uploader_id" | "uploader_school_number">)[] {
  return cards.map((card) => ({ ...card, uploader_username: "", tagged_usernames: [], uploader_id: "", uploader_school_number: "" }));
}
