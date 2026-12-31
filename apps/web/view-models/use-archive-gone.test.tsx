import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_PHOTOS_QUESTION, LISTS_FRESH_MS, LIST_QUESTIONS } from "@ajinkyans/core";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { holdPage } from "@/lib/page-hold";
import { makeQueryClient } from "@/lib/query-client";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeFeed } from "@/screen-test/fake-feed";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { useArchive } from "./use-archive";

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));
let onScreen: string[] = [];
vi.mock("@/lib/photos-on-screen", () => ({ photosOnScreen: () => onScreen }));

// The Feed after a while: the member goes to another tab, or puts the phone down, and comes back.
const minute = (n: number) => new Date(Date.UTC(2026, 10, 1) - n * 60_000).toISOString();
const cards = Array.from({ length: PHOTO_PAGE_SIZE * 4 + 3 }, (_, n) => photoCard(cardId(n + 1), { created_at: minute(n) }));
const TOTAL = cards.length;
let gone: Set<string>;
let server: ReturnType<typeof fakeFeed>;
let queries: ReturnType<typeof makeQueryClient>;
/** Stands in the way of the question which photographs are gone, when a test says so. */
let trouble: (() => Response | Promise<Response>) | null;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queries}>
    <SupabaseContext.Provider value={{} as CoreClient}>{children}</SupabaseContext.Provider>
  </QueryClientProvider>
);
const later = (ms = LISTS_FRESH_MS + 1) => vi.setSystemTime(Date.now() + ms);
const comesBack = () => act(async () => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
const open = () => renderHook(() => useArchive(undefined, null), { wrapper });
type Feed = ReturnType<typeof open>;
const shown = ({ result }: Feed) => result.current.tiles.map(({ id }) => id);
/** Goes on to the end, as the screen does by itself while the end is in sight. */
async function readOn(feed: Feed, until: number) {
  await waitFor(() => {
    if (feed.result.current.canLoadMore) act(() => feed.result.current.loadMore());
    expect(feed.result.current.tiles).toHaveLength(until);
  });
}
const quiet = () => waitFor(() => expect(queries.isFetching()).toBe(0));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  window.history.replaceState(null, "");
  gone = new Set();
  trouble = null;
  onScreen = [];
  photos = fakeDevicePhotos();
  queries = makeQueryClient();
  server = fakeFeed(({ cursor }) => {
    const there = cards.filter(({ id }) => !gone.has(id));
    const from = cursor ? there.findIndex(({ created_at }) => created_at < cursor.createdAt) : 0;
    return there.slice(from, from + PHOTO_PAGE_SIZE);
  }, (asked) => trouble?.() ?? asked.filter((id) => gone.has(id)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("coming back to the Feed when a photograph is gone", () => {
  it.each([
    ["the first page", cardId(2)],
    ["a page after it", cardId(PHOTO_PAGE_SIZE + 5)],
  ])("does not show it any more, though the list went straight on past the old pages: %s", async (_, removed) => {
    const before = open();
    await readOn(before, TOTAL);
    before.unmount();
    gone.add(removed);
    later();
    const back = open();
    // The old pages are in hand, so the end comes into sight again and again before the server has answered.
    act(() => back.result.current.loadMore());
    act(() => back.result.current.loadMore());
    await quiet();
    await readOn(back, TOTAL - 1);
    expect(shown(back)).not.toContain(removed);
  });

  it.each([
    ["the first page", 2],
    ["a page in the middle", PHOTO_PAGE_SIZE * 2 + 5],
    ["the last page", TOTAL - 1],
  ])("sees it at the first return when the app was only put away, four pages down, at once or after a while: %s", async (_, n) => {
    for (const away of [0, LISTS_FRESH_MS + 1]) {
      gone.clear();
      queries.clear();
      const feed = open();
      await readOn(feed, TOTAL);
      gone.add(cardId(n));
      later(away);
      await comesBack();
      await waitFor(() => expect(shown(feed)).not.toContain(cardId(n)));
      expect(photos.forget).toHaveBeenLastCalledWith(cardId(n));
      await readOn(feed, TOTAL - 1);
      expect(shown(feed)).not.toContain(cardId(n));
      feed.unmount();
      later(LIST_QUESTIONS.oneBackMs * LIST_QUESTIONS.atOnce);
    }
  });

  it("sees it within the first minute after an answer too, when it is on the screen, and asks only about the screen", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    await comesBack();
    await waitFor(() => expect(server.questions.flat()).toHaveLength(TOTAL));
    server.questions.length = 0;
    onScreen = [cardId(40), cardId(41)];
    gone.add(cardId(41));
    later(LIST_QUESTIONS.screenAgainMs);
    await comesBack();
    await waitFor(() => expect(shown(feed)).not.toContain(cardId(41)));
    expect(server.questions).toEqual([onScreen]);
  });

  it("sees it at the way back from another tab too, before the lists are read again", async () => {
    const before = open();
    await readOn(before, TOTAL);
    before.unmount();
    gone.add(cardId(PHOTO_PAGE_SIZE + 5));
    later(1000);
    const back = open();
    await waitFor(() => expect(server.questions.flat()).toHaveLength(TOTAL));
    await readOn(back, TOTAL - 1);
    expect(shown(back)).not.toContain(cardId(PHOTO_PAGE_SIZE + 5));
    expect(photos.forget.mock.calls).toEqual([[cardId(PHOTO_PAGE_SIZE + 5)]]);
  });

  it("asks nothing when the Feed is opened for the first time", async () => {
    const feed = open();
    await waitFor(() => expect(feed.result.current.canLoadMore).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.questions).toEqual([]);
  });

  it("waits while something is open over the page: words being typed, photographs being chosen", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const before = shown(feed);
    const [viewer, sheet] = [holdPage(), holdPage()];
    gone.add(cardId(2));
    await comesBack();
    await waitFor(() => expect(photos.forget).toHaveBeenCalledWith(cardId(2)));
    act(viewer);
    expect(shown(feed)).toEqual(before);
    act(sheet);
    await waitFor(() => expect(shown(feed)).not.toContain(cardId(2)));
  });

  it("does not show it at the way back either, when the member went to another page before the Feed could start again", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    act(() => feed.result.current.openPhotograph(cardId(30)));
    gone.add(cardId(2));
    await comesBack();
    await waitFor(() => expect(photos.forget).toHaveBeenCalledWith(cardId(2)));
    feed.unmount();
    const back = open();
    await quiet();
    await waitFor(() => expect(back.result.current.tiles.length).toBeGreaterThan(0));
    expect(shown(back)).not.toContain(cardId(2));
  });

  it("closes a photograph that is gone itself, unless a sheet is open over it", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const pressed = cardId(30);
    act(() => feed.result.current.openPhotograph(pressed));
    const viewer = holdPage();
    window.history.pushState({ sheet: true }, "");
    const sheet = holdPage();
    gone.add(pressed);
    await comesBack();
    await waitFor(() => expect(photos.forget).toHaveBeenCalledWith(pressed));
    expect(feed.result.current.openPhoto?.id).toBe(pressed);
    window.history.replaceState(null, "");
    act(sheet);
    await waitFor(() => expect(feed.result.current.openPhoto).toBeNull());
    act(viewer);
    expect(shown(feed)).not.toContain(pressed);
  });

  it("waits while the member looks at another photograph, and closes the one that is gone", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const last = cards.at(-1)!.id;
    act(() => feed.result.current.openPhotograph(last));
    gone.add(cardId(2));
    later();
    await comesBack();
    await quiet();
    expect(feed.result.current.openPhoto?.id).toBe(last);
    act(() => feed.result.current.closePhotograph());
    await waitFor(() => expect(shown(feed)).not.toContain(cardId(2)));
  });
});

describe("coming back to the Feed without a clear answer", () => {
  const answers: [string, () => Response | Promise<Response>][] = [
    ["offline", () => Promise.reject(new TypeError("offline"))],
    ["an error", () => Response.json({ gone: [cardId(2)] }, { status: 503 })],
    ["the limit of the hour", () => Response.json({ error: "slow down" }, { status: 429 })],
    ["nonsense", () => Response.json({ gone: "all" })],
    ["one that nobody asked about", () => Response.json({ gone: [cardId(2), cardId(999)] })],
  ];
  it.each(answers)("changes nothing and wipes nothing: %s", async (_, answer) => {
    const feed = open();
    await readOn(feed, TOTAL);
    const before = feed.result.current.tiles;
    const reads = server.asked.length;
    gone.add(cardId(2));
    trouble = answer;
    await comesBack();
    await waitFor(() => expect(server.questions).toHaveLength(1));
    await quiet();
    expect(feed.result.current.tiles).toBe(before);
    expect([server.asked.length, photos.forget.mock.calls, feed.result.current.error]).toEqual([reads, [], null]);
    trouble = null;
    await comesBack();
    await waitFor(() => expect(shown(feed)).not.toContain(cardId(2)));
  });
});

describe("coming back to the Feed when nothing that was shown is gone", () => {
  it("asks about each photograph once, those on the screen first, and leaves everything as it stands", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const before = feed.result.current.tiles;
    const reads = server.asked.length;
    onScreen = [cardId(50), cardId(51)];
    await comesBack();
    await waitFor(() => expect(server.questions.flat()).toHaveLength(TOTAL));
    expect(server.questions[0]!.slice(0, 2)).toEqual(onScreen);
    expect(new Set(server.questions.flat())).toEqual(new Set(before.map(({ id }) => id)));
    expect(server.questions.every(({ length }) => length <= KEPT_PHOTOS_QUESTION.ids)).toBe(true);
    await quiet();
    expect(feed.result.current.tiles).toBe(before);
    expect([server.asked.length, photos.forget.mock.calls]).toEqual([reads, []]);
  });

  it("keeps the place when the one that is gone is only on the next page, read ahead: that page is read again before it is shown", async () => {
    const feed = open();
    await readOn(feed, PHOTO_PAGE_SIZE * 2);
    const next = cardId(PHOTO_PAGE_SIZE * 2 + 5);
    await waitFor(() => expect(server.asked).toHaveLength(3));
    await quiet();
    const before = feed.result.current.tiles;
    gone.add(next);
    await comesBack();
    await waitFor(() => expect(photos.forget.mock.calls).toEqual([[next]]));
    expect(feed.result.current.tiles).toBe(before);
    act(() => feed.result.current.loadMore());
    expect(shown(feed)).not.toContain(next);
    await readOn(feed, TOTAL - 1);
    expect(shown(feed)).not.toContain(next);
  });

  it("keeps the place, also when something new is on top", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const before = shown(feed);
    cards.unshift(photoCard(cardId(900), { created_at: minute(-5) }));
    later();
    await comesBack();
    await quiet();
    cards.shift();
    expect(shown(feed)).toEqual(before);
  });

  it("does not read the first page again for somebody who only goes on, however long they looked at it", async () => {
    const feed = open();
    await waitFor(() => expect(feed.result.current.canLoadMore).toBe(true));
    await quiet();
    gone.add(cardId(2));
    later();
    act(() => feed.result.current.loadMore());
    await quiet();
    expect(shown(feed)).toContain(cardId(2));
    expect(server.asked.filter(({ cursor }) => cursor === null)).toHaveLength(1);
  });

  it("keeps the place when the member removed a photograph from the list themselves", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    act(() => feed.result.current.removePhotograph(cardId(2)));
    gone.add(cardId(2));
    await act(() => queries.invalidateQueries());
    await comesBack();
    await quiet();
    expect(shown(feed)).toHaveLength(TOTAL - 1);
    expect(server.questions.flat()).not.toContain(cardId(2));
  });
});
