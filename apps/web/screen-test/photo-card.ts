import type { PhotoCard } from "@ajinkyans/core";

// One made-up photograph for screen tests, so each test file does not keep its own copy of the same card.
export const CARD_UPDATED_AT = "2026-12-18T10:00:00.123456+00:00";

export const cardId = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;

export function photoCard(id: string, over: Partial<PhotoCard> = {}): PhotoCard {
  return {
    id,
    uploader_id: "u1",
    uploader_username: "Asha",
    uploader_school_number: "1001",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: [],
    updated_at: CARD_UPDATED_AT,
    width: null,
    height: null,
    ...over,
  };
}
