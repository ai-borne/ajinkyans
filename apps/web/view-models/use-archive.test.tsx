import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LISTS_FRESH_MS } from "@ajinkyans/core";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { makeQueryClient } from "@/lib/query-client";
import { fakeFeed, toCards } from "@/screen-test/fake-feed";
import { useArchive } from "./use-archive";

const idOf = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;

// Newest posted first: a higher index was posted earlier. Capture dates run the other way on purpose.
function card(n: number) {
  return {
    id: idOf(n),
    uploader_id: "u1",
    uploader_username: "Asha",
    uploader_school_number: "1001",
    capture_year: 1960 + n,
    capture_on: `${1960 + n}-01-01`,
    decade: null,
    batch_year: 1998,
    house: null,
    occasion: null,
    occasion_note: null,
    created_at: `2026-12-18T10:${String(59 - n).padStart(2, "0")}:00+00:00`,
    tagged_usernames: [],
    updated_at: "2026-12-18T11:00:00+00:00",
    width: 4000,
    height: 3000,
    moderation_status: "clear",
    like_count: 5,
    liked_by_me: n === 0,
  };
}
const cards = (from: number, count: number) => Array.from({ length: count }, (_, index) => card(from + index));

type Rows = ReturnType<typeof card>[];

// Answers with the page that follows the cursor it was asked for or, for a filtered request, the filtered page it was given.
const fakeServer = (pages: Record<string, Rows>, filtered: Rows | "fails" = []) =>
  fakeFeed(({ batchYear, house, decade, cursor }) => (batchYear != null || house != null || decade != null ? filtered : (pages[cursor?.id ?? "first"] ?? [])));

// Signed in, with nothing to read: the lists come from the app's own server, so a call to the database fails the test.
const signedIn = {} as CoreClient;

function wrapper(client: CoreClient | null = signedIn, queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  };
}

const ids = (tiles: { id: string }[]) => tiles.map((tile) => tile.id);

// The first page as the server hands it over: the same cards the browser's own read makes.
const handedOver = (from: number, count: number) => toCards(cards(from, count));

afterEach(() => vi.unstubAllGlobals());

describe("useArchive with the first page in hand", () => {
  it("shows the photographs from its very first drawing, with nothing asked for", async () => {
    const server = fakeServer({ first: cards(0, 3) });
    const first = handedOver(0, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(signedIn, makeQueryClient()) });
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    expect(result.current.blocked).toBeNull();
    expect(result.current.presentation.mode).toBe("browse");
    await act(async () => undefined);
    expect(server.asked).toEqual([]);
  });

  it("asks for the second page as usual, after the last photograph it was handed", async () => {
    const last = idOf(PHOTO_PAGE_SIZE - 1);
    const server = fakeServer({ [last]: cards(PHOTO_PAGE_SIZE, 2) });
    const first = handedOver(0, PHOTO_PAGE_SIZE);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(signedIn, makeQueryClient()) });
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 2));
    expect(server.asked.map((page) => page.cursor?.id)).toEqual([last]);
  });

  it("does not pass the first page off as the answer to a filter", async () => {
    const server = fakeServer({}, cards(7, 1));
    const first = handedOver(0, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(signedIn, makeQueryClient()) });
    act(() => result.current.setHouse("tilak"));
    expect(result.current.tiles).toEqual([]);
    await waitFor(() => expect(ids(result.current.tiles)).toEqual([idOf(7)]));
    act(() => result.current.clearFilters());
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    expect(server.asked).toHaveLength(1);
  });

  // Telling "nothing matches" from "nothing at all" looks at the first page, which here was handed over and never asked for.
  it("says that a filter matched nothing, and does not go on loading", async () => {
    const server = fakeServer({}, []);
    const first = handedOver(0, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(signedIn, makeQueryClient()) });
    act(() => result.current.setHouse("tilak"));
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("filtered-empty");
    expect(server.asked).toHaveLength(1);
  });

  it("invites the first photograph at once when the server found the archive empty", () => {
    const { result } = renderHook(() => useArchive(undefined, null, []), { wrapper: wrapper(signedIn, makeQueryClient()) });
    expect(result.current.blocked).toBeNull();
    expect(result.current.presentation.mode).toBe("invite");
  });

  it("counts the page's age from when it was opened, so one left open too long is read again", async () => {
    const queries = makeQueryClient();
    vi.spyOn(performance, "timeOrigin", "get").mockReturnValue(Date.now() - LISTS_FRESH_MS - 1);
    const server = fakeServer({ first: cards(0, 4) });
    const first = handedOver(1, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(signedIn, queries) });
    expect(result.current.tiles).toHaveLength(3);
    await waitFor(() => expect(result.current.tiles).toHaveLength(4));
    expect(server.asked).toHaveLength(1);
  });
});

describe("useArchive (the Feed)", () => {
  it("reads the Feed from the app's own server, newest posted first, in that one call and no other", async () => {
    const server = fakeServer({ first: cards(0, 3) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.tiles).toHaveLength(3));
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    expect(server.asked).toHaveLength(1);
    expect(server.asked[0]).toMatchObject({ batchYear: null, cursor: null, mine: false });
  });

  it("shows each photograph's likes from the card itself, so no likes are asked for", async () => {
    const server = fakeServer({ first: cards(0, 3) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.tiles).toHaveLength(3));
    expect(result.current.likes.viewOf(idOf(0))).toEqual({ liked: true, count: 5 });
    expect(result.current.likes.viewOf(idOf(1))).toEqual({ liked: false, count: 5 });
    expect(server.asked).toHaveLength(1);
  });

  it("is an empty archive, with an invitation, after one call when the unfiltered Feed has nothing", async () => {
    const server = fakeServer({ first: [] });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("invite");
    expect(server.asked).toHaveLength(1);
  });

  it("asks for the next page from the last photograph's posted time and id, and joins pages without duplicates", async () => {
    const first = cards(0, PHOTO_PAGE_SIZE);
    const lastOfFirst = first[first.length - 1];
    if (!lastOfFirst) throw new Error("no first page");
    // The second page repeats the first page's last photograph, as if it had been read twice.
    const server = fakeServer({ first, [lastOfFirst.id]: [lastOfFirst, ...cards(PHOTO_PAGE_SIZE, 2)] });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 2));
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, PHOTO_PAGE_SIZE + 2)));
    expect(server.asked[1]?.cursor).toEqual({ createdAt: lastOfFirst.created_at, id: lastOfFirst.id });
  });

  it("detects the end of the Feed: a short page, or an empty page after a full one, offers no more", async () => {
    fakeServer({ first: cards(0, 2) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.tiles).toHaveLength(2));
    expect(result.current.canLoadMore).toBe(false);

    const first = cards(0, PHOTO_PAGE_SIZE);
    const full = fakeServer({ first });
    const feed = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(feed.result.current.canLoadMore).toBe(true));
    act(() => feed.result.current.loadMore());
    await waitFor(() => expect(full.asked.some((page) => page.cursor != null)).toBe(true));
    await waitFor(() => expect(feed.result.current.loading).toBe(false));
    expect(feed.result.current.canLoadMore).toBe(false);
    expect(ids(feed.result.current.tiles)).toEqual(ids(first));
  });

  it("reads a Batch page as the Feed filtered to that year, and asks nothing more while it has photographs", async () => {
    const server = fakeServer({ first: cards(0, 1) }, cards(0, 1));
    const { result } = renderHook(() => useArchive(1998, 1998), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.tiles).toHaveLength(1));
    expect(server.asked).toHaveLength(1);
    expect(server.asked[0]).toMatchObject({ batchYear: 1998, mine: false });
    expect(result.current.presentation.mode).toBe("browse");
  });

  it("invites the first photograph to an empty Batch page after that one call, whatever the rest of the archive holds", async () => {
    const server = fakeServer({ first: cards(0, 2) }, []);
    const { result } = renderHook(() => useArchive(1980, 1998), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation).toMatchObject({ mode: "invite", invite: copy.archive.batchInvite(1980), uploadHref: "/me?add=1&batch=1980" });
    expect(server.asked.map((page) => page.batchYear)).toEqual([1980]);
  });

  it("offers to clear a filter that matches nothing in a batch, which it knows from the page it already had", async () => {
    const server = fakeFeed(({ house }) => (house ? [] : cards(0, 2)));
    const { result } = renderHook(() => useArchive(1980, null), { wrapper: wrapper(signedIn, makeQueryClient()) });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    act(() => result.current.setHouse("tilak"));
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("filtered-empty");
    expect(server.asked.map(({ batchYear, house }) => [batchYear, house])).toEqual([[1980, null], [1980, "tilak"]]);
    act(() => result.current.clearFilters());
    expect(result.current.presentation.mode).toBe("browse");
    expect(result.current.tiles).toHaveLength(2);
  });

  it("waits, without showing an empty page, until it knows whether the archive or only the filter is empty", async () => {
    fakeServer({ first: [] }, []);
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    act(() => result.current.setHouse("tilak"));
    expect(result.current.blocked).toBe("loading");
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("invite");
  });

  it("says the Feed could not be read when the call fails, with the content file's words", async () => {
    fakeServer({ first: [] }, "fails");
    const { result } = renderHook(() => useArchive(1980, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.blocked).toBe("error"));
    expect(result.current.error).toBe(copy.archive.loadFailed);
  });
});

describe("the Feed's next page, slow or failed", () => {
  const first = cards(0, PHOTO_PAGE_SIZE);

  it("leaves the photographs already shown where they are, with their screen, while it is on its way and if it does not come", async () => {
    let answer: (value: Response) => void = () => undefined;
    const answers = [Response.json({ photos: toCards(first) }), new Promise<Response>((resolve) => (answer = resolve))];
    vi.stubGlobal("fetch", vi.fn(async () => answers.shift() ?? Response.json({ photos: toCards(cards(PHOTO_PAGE_SIZE, 2)) })));
    const world = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    world.mockRestore();
    act(() => result.current.loadMore());
    expect(result.current).toMatchObject({ blocked: null, loading: true, canLoadMore: false, moreFailed: false });
    expect(result.current.presentation.mode).toBe("browse");
    expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE);

    await act(async () => answer(Response.json({}, { status: 503 })));
    await waitFor(() => expect(result.current.moreFailed).toBe(true));
    expect(result.current).toMatchObject({ blocked: null, loading: false, canLoadMore: true, error: null });
    expect(result.current.presentation.mode).toBe("browse");
    expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE);

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 2));
    expect(result.current).toMatchObject({ moreFailed: false, canLoadMore: false });
  });
});

describe("the Feed's next page, fetched ahead", () => {
  const first = cards(0, PHOTO_PAGE_SIZE);
  const second = cards(PHOTO_PAGE_SIZE, PHOTO_PAGE_SIZE);
  const lastOf = (page: Rows) => page[page.length - 1]!.id;

  it("is there before it is asked for, so Load more shows it at once, and then the one after it is fetched", async () => {
    const server = fakeServer({ first, [lastOf(first)]: second });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(signedIn, makeQueryClient()) });
    await waitFor(() => expect(server.asked.map((page) => page.cursor?.id)).toEqual([undefined, lastOf(first)]));
    await act(async () => undefined);
    expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE);
    act(() => result.current.loadMore());
    expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE * 2);
    await waitFor(() => expect(server.asked.map((page) => page.cursor?.id)).toEqual([undefined, lastOf(first), lastOf(second)]));
  });

  it("keeps to the filter that is chosen", async () => {
    const server = fakeServer({}, first);
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(signedIn, makeQueryClient()) });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    act(() => result.current.setHouse("tilak"));
    await waitFor(() => expect(server.asked).toHaveLength(3));
    expect(server.asked[2]).toMatchObject({ house: "tilak", cursor: { id: lastOf(first) } });
  });

  it("is not asked for by a visitor with no session", async () => {
    const server = fakeServer({ first });
    renderHook(() => useArchive(undefined, null, handedOver(0, PHOTO_PAGE_SIZE)), { wrapper: wrapper(null, makeQueryClient()) });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
    expect(server.asked).toEqual([]);
  });
});
