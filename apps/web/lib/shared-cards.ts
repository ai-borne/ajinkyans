import type { PhotoCard, SharedPhotoCard } from "@ajinkyans/core";

// What a batch family link's list sends (Phase 11): the photograph's own facts and nothing about any member. The uploader's
// name, school number, member id and the tagged names are blanked on the server, so a family visitor sees no other member's details at all.
export function sharedCards<T extends SharedPhotoCard>(cards: readonly T[]): (T & Pick<PhotoCard, "uploader_id" | "uploader_school_number">)[] {
  return cards.map((card) => ({ ...card, uploader_username: "", tagged_usernames: [], uploader_id: "", uploader_school_number: "" }));
}
