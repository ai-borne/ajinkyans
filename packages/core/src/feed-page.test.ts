import { describe, expect, it, vi } from "vitest";
import { PHOTO_PAGE_SIZE } from "./constants";
import type { FeedCard } from "./feed-card";
import { fetchFeedPage, feedPagePath, keepLinks, type AskServer } from "./feed-page";
import { readFeedRequest } from "./feed-request";
import { OCCASIONS, PHOTO_HOUSES, YEAR_MAX_ABSOLUTE, YEAR_MIN } from "./constants";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const cursor = { createdAt: "2026-12-18T10:00:00.123456+00:00", id };
const read = (path: string) => readFeedRequest(new URL(path, "https://example.test").searchParams);
const nothing = { batchYear: null, decade: null, house: null, occasion: null, schoolNumber: null, cursor: null, mine: false };

describe("a page of photographs, as the browser or an app asks the server for it", () => {
  it("says every filter in the address, and the server reads back exactly what was asked", () => {
    expect(feedPagePath({})).toBe("/api/v1/feed");
    expect(read(feedPagePath({}))).toEqual(nothing);
    const asked = { batchYear: 1998, decade: 1990, house: "tilak", occasion: "sports", schoolNumber: "1204", cursor, mine: true } as const;
    expect(read(feedPagePath(asked))).toEqual(asked);
  });

  it("allows every house and occasion there is", () => {
    for (const { value } of PHOTO_HOUSES) expect(read(`/x?house=${value}`)?.house).toBe(value);
    for (const { value } of OCCASIONS) expect(read(`/x?occasion=${value}`)?.occasion).toBe(value);
    for (const year of [YEAR_MIN, YEAR_MAX_ABSOLUTE]) expect(read(`/x?batch=${year}`)?.batchYear).toBe(year);
  });

  // Whatever is refused here never reaches the database.
  for (const query of [
    `batch=${YEAR_MIN - 1}`, `batch=${YEAR_MAX_ABSOLUTE + 1}`, "batch=19e2", "batch=1998.5", "batch=", "batch=-1998", "batch=1998&batch=1999",
    "decade=1995", "decade=0", "decade=9990", "house=nowhere", "house=constructor", "occasion=party", "schoolNumber=12ab", "schoolNumber=1234567", "schoolNumber=",
    "mine=0", "mine=yes", "uploader=11111111-1111-4111-8111-111111111111", `photo=${id}`, "limit=1000", "p_limit=1000",
    `id=${id}`, "createdAt=2026-12-18T10:00:00Z", `createdAt=yesterday&id=${id}`, `createdAt=2026-12-18T10:00:00Z&id=7`, `createdAt=${"9".repeat(500)}&id=${id}`,
  ]) {
    it(`refuses ?${query.slice(0, 60)}`, () => expect(read(`/x?${query}`)).toBeNull());
  }

  it("is read from the one address, and gives the cards as they came", async () => {
    const ask = vi.fn<AskServer>(async () => Response.json({ photos: [{ id }] }));
    expect(await fetchFeedPage(ask, { batchYear: 1998 })).toEqual([{ id }]);
    expect(ask.mock.calls).toEqual([[feedPagePath({ batchYear: 1998 })]]);
  });

  it("throws for a refusal, and for an answer that holds no list, so an empty archive is never shown by mistake", async () => {
    for (const answer of [Response.json({ error: "no" }, { status: 503 }), Response.json({}), new Response("<html>")]) {
      await expect(fetchFeedPage(async () => answer, {})).rejects.toThrow();
    }
  });
});

describe("a list read again", () => {
  const link = (until: number) => ({ by: "u1", until, signature: "a" });
  const card = (n: number, over: Partial<FeedCard> = {}) => ({ id: `p${n}`, updated_at: "t1", like_count: 1, link: link(1), ...over }) as FeedCard;

  it("keeps the address each photograph already has, so a picture on the screen is not loaded twice, and takes everything else that is new", () => {
    const after = keepLinks([card(1), card(2)], [card(1, { link: link(2), like_count: 9 }), card(3, { link: link(2) })]);
    expect(after).toEqual([card(1, { like_count: 9 }), card(3, { link: link(2) })]);
  });

  it("takes the new address of a photograph whose files changed", () => {
    const changed = card(1, { updated_at: "t2", link: link(2) });
    expect(keepLinks([card(1)], [changed])).toEqual([changed]);
  });

  it("changes nothing on the first read", () => {
    const now = Array.from({ length: PHOTO_PAGE_SIZE }, (_, n) => card(n));
    expect(keepLinks(undefined, now)).toBe(now);
  });
});
