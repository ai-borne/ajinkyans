import { describe, expect, it } from "vitest";
import { cardFromFeedRow, cardsFromHeldRows } from "./feed-card";
import type { FeedRow } from "./database-screens";

const row: FeedRow = {
  id: "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01",
  uploader_id: "11111111-1111-4111-8111-111111111111",
  uploader_username: "Ravi",
  uploader_school_number: "1204",
  capture_year: 1998,
  capture_on: "1998-06-21",
  decade: 1990,
  batch_year: 2001,
  house: "karve",
  occasion: "sports",
  occasion_note: null,
  created_at: "2026-12-18T10:00:00.123456+00:00",
  tagged_usernames: ["Mira"],
  updated_at: "2026-12-18T10:05:00+00:00",
  width: 4000,
  height: 3000,
  moderation_status: "clear",
  like_count: 3,
  liked_by_me: true,
};

describe("cardFromFeedRow", () => {
  it("is the row with its status turned into held and no raw status left on the card", () => {
    const card = cardFromFeedRow(row);
    expect(card).toMatchObject({ id: row.id, uploader_username: "Ravi", tagged_usernames: ["Mira"], updated_at: row.updated_at });
    expect(card).toMatchObject({ width: 4000, height: 3000, held: false, like_count: 3, liked_by_me: true });
    expect(card).not.toHaveProperty("moderation_status");
  });

  it("leaves the uploader's school number behind on the server, so no page ever holds one", () => {
    expect(JSON.stringify(cardFromFeedRow(row))).not.toContain("1204");
  });

  it("marks a photograph held while it is not clear", () => {
    for (const status of ["pending", "quarantined", "rejected"] as const) {
      expect(cardFromFeedRow({ ...row, moderation_status: status }).held).toBe(true);
    }
  });

  it("never guesses: an unreadable status is neither held nor clear, and a half-known size is no size", () => {
    const card = cardFromFeedRow({ ...row, moderation_status: null as never, width: 4000, height: null });
    expect(card).toMatchObject({ held: null, width: null, height: null });
  });

  it("gives no like facts that are not a whole count and a yes or no", () => {
    for (const bad of [-1, 1.5, "3", null, Number.NaN]) {
      expect(cardFromFeedRow({ ...row, like_count: bad as never })).toMatchObject({ like_count: null, liked_by_me: true });
    }
    expect(cardFromFeedRow({ ...row, liked_by_me: "yes" as never })).toMatchObject({ like_count: 3, liked_by_me: null });
  });

  it("leaves the row it was given untouched", () => {
    const copy = structuredClone(row);
    cardFromFeedRow(row);
    expect(row).toEqual(copy);
  });
});

describe("cardsFromHeldRows", () => {
  const held = {
    id: row.id,
    uploader_id: row.uploader_id,
    uploader_username: "Ravi",
    capture_year: 1998,
    capture_on: null,
    batch_year: 2001,
    house: null,
    occasion: null,
    occasion_note: null,
    moderation_status: "quarantined" as const,
    created_at: row.created_at,
    updated_at: row.updated_at,
    width: 900,
    height: 600,
  };

  it("adds the files' time, the size and held to each row, in the same call's answer", () => {
    expect(cardsFromHeldRows([held])[0]).toMatchObject({ id: row.id, updated_at: row.updated_at, width: 900, height: 600, held: true });
  });

  it("gives an empty list for nothing", () => {
    expect(cardsFromHeldRows([])).toEqual([]);
  });
});
