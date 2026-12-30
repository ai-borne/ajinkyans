import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LISTS_FRESH_MS } from "@ajinkyans/core";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { makeQueryClient } from "@/lib/query-client";
import { fakeFeed } from "@/screen-test/fake-feed";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { useArchive } from "./use-archive";

// The Feed after a while: the member goes to another tab, or puts the phone down, and comes back.
const minute = (n: number) => new Date(Date.UTC(2026, 10, 1) - n * 60_000).toISOString();
const cards = Array.from({ length: PHOTO_PAGE_SIZE * 2 + 3 }, (_, n) => photoCard(cardId(n + 1), { created_at: minute(n) }));
const TOTAL = cards.length;
let gone: Set<string>;
let server: ReturnType<typeof fakeFeed>;
let queries: ReturnType<typeof makeQueryClient>;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queries}>
    <SupabaseContext.Provider value={{} as CoreClient}>{children}</SupabaseContext.Provider>
  </QueryClientProvider>
);
const later = () => vi.setSystemTime(Date.now() + LISTS_FRESH_MS + 1);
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
  queries = makeQueryClient();
  server = fakeFeed(({ cursor }) => {
    const there = cards.filter(({ id }) => !gone.has(id));
    const from = cursor ? there.findIndex(({ created_at }) => created_at < cursor.createdAt) : 0;
    return there.slice(from, from + PHOTO_PAGE_SIZE);
  });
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

  it("sees it too when the app was only put away, with the Feed open further down", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    gone.add(cardId(2));
    later();
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(shown(feed)).not.toContain(cardId(2)));
  });

  it("waits while the member looks at another photograph, and closes the one that is gone", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const last = cards.at(-1)!.id;
    act(() => feed.result.current.openPhotograph(last));
    gone.add(cardId(2));
    later();
    await act(async () => void window.dispatchEvent(new Event("visibilitychange")));
    await quiet();
    expect(feed.result.current.openPhoto?.id).toBe(last);
    act(() => feed.result.current.closePhotograph());
    await waitFor(() => expect(shown(feed)).not.toContain(cardId(2)));
  });
});

describe("coming back to the Feed when nothing that was shown is gone", () => {
  it("keeps the place, also when something new is on top", async () => {
    const feed = open();
    await readOn(feed, TOTAL);
    const before = shown(feed);
    cards.unshift(photoCard(cardId(900), { created_at: minute(-5) }));
    later();
    await act(async () => void window.dispatchEvent(new Event("visibilitychange")));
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
    await quiet();
    expect(shown(feed)).toHaveLength(TOTAL - 1);
  });
});
