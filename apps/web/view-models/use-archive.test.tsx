import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { LISTS_FRESH_MS } from "@ajinkyans/core";
import { PHOTO_PAGE_SIZE, fetchPhotos, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { makeQueryClient } from "@/lib/query-client";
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

type Args = Record<string, unknown>;

// Answers feed_photos with the page that follows the cursor it was sent (or, for a filtered call, the filtered pages it
// was given), and records every call it gets. Reading a table, or any other function, fails the test: the Feed is one call.
function fakeClient(pages: Record<string, ReturnType<typeof card>[]>, filtered: ReturnType<typeof card>[] | "fails" = []) {
  const calls: { fn: string; args: Args }[] = [];
  const client = {
    rpc: (fn: string, args: Args) => {
      calls.push({ fn, args });
      if (fn !== "feed_photos") return Promise.reject(new Error(`the Feed must not call ${fn}`));
      const narrowed = args.p_batch != null || args.p_house != null || args.p_decade != null;
      if (narrowed && filtered === "fails") return Promise.resolve({ data: null, error: { message: "denied" } });
      if (narrowed) return Promise.resolve({ data: filtered, error: null });
      return Promise.resolve({ data: pages[String(args.p_cursor_id ?? "first")] ?? [], error: null });
    },
    from: () => {
      throw new Error("the Feed reads no table");
    },
  } as unknown as CoreClient;
  return { client, calls };
}

function wrapper(client: CoreClient, queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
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
const handedOver = (from: number, count: number) => fetchPhotos(fakeClient({ first: cards(from, count) }).client, {});

describe("useArchive with the first page in hand", () => {
  it("shows the photographs from its very first drawing, with nothing asked for", async () => {
    const database = fakeClient({ first: cards(0, 3) });
    const first = await handedOver(0, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(database.client, makeQueryClient()) });
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    expect(result.current.blocked).toBeNull();
    expect(result.current.presentation.mode).toBe("browse");
    await act(async () => undefined);
    expect(database.calls).toEqual([]);
  });

  it("asks for the second page as usual, after the last photograph it was handed", async () => {
    const last = idOf(PHOTO_PAGE_SIZE - 1);
    const database = fakeClient({ [last]: cards(PHOTO_PAGE_SIZE, 2) });
    const first = await handedOver(0, PHOTO_PAGE_SIZE);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(database.client, makeQueryClient()) });
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 2));
    expect(database.calls.map((call) => call.args.p_cursor_id)).toEqual([last]);
  });

  it("does not pass the first page off as the answer to a filter", async () => {
    const database = fakeClient({}, cards(7, 1));
    const first = await handedOver(0, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(database.client, makeQueryClient()) });
    act(() => result.current.setHouse("tilak"));
    expect(result.current.tiles).toEqual([]);
    await waitFor(() => expect(ids(result.current.tiles)).toEqual([idOf(7)]));
    act(() => result.current.clearFilters());
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    expect(database.calls).toHaveLength(1);
  });

  // Telling "nothing matches" from "nothing at all" looks at the first page, which here was handed over and never asked for.
  it("says that a filter matched nothing, and does not go on loading", async () => {
    const database = fakeClient({}, []);
    const first = await handedOver(0, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(database.client, makeQueryClient()) });
    act(() => result.current.setHouse("tilak"));
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("filtered-empty");
    expect(database.calls).toHaveLength(1);
  });

  it("invites the first photograph at once when the server found the archive empty", () => {
    const { result } = renderHook(() => useArchive(undefined, null, []), { wrapper: wrapper(fakeClient({}).client, makeQueryClient()) });
    expect(result.current.blocked).toBeNull();
    expect(result.current.presentation.mode).toBe("invite");
  });

  it("counts the page's age from when it was opened, so one left open too long is read again", async () => {
    const queries = makeQueryClient();
    vi.spyOn(performance, "timeOrigin", "get").mockReturnValue(Date.now() - LISTS_FRESH_MS - 1);
    const database = fakeClient({ first: cards(0, 4) });
    const first = await handedOver(1, 3);
    const { result } = renderHook(() => useArchive(undefined, null, first), { wrapper: wrapper(database.client, queries) });
    expect(result.current.tiles).toHaveLength(3);
    await waitFor(() => expect(result.current.tiles).toHaveLength(4));
    expect(database.calls).toHaveLength(1);
  });
});

describe("useArchive (the Feed)", () => {
  it("reads the Feed through feed_photos, newest posted first, in that one call and no other", async () => {
    const database = fakeClient({ first: cards(0, 3) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.tiles).toHaveLength(3));
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    expect(database.calls.map((call) => call.fn)).toEqual(["feed_photos"]);
    expect("p_cursor_capture_on" in (database.calls[0]?.args ?? {})).toBe(false);
  });

  it("shows each photograph's likes from the card itself, so no likes are asked for", async () => {
    const database = fakeClient({ first: cards(0, 3) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.tiles).toHaveLength(3));
    expect(result.current.likes.viewOf(idOf(0))).toEqual({ liked: true, count: 5 });
    expect(result.current.likes.viewOf(idOf(1))).toEqual({ liked: false, count: 5 });
    expect(database.calls).toHaveLength(1);
  });

  it("is an empty archive, with an invitation, after one call when the unfiltered Feed has nothing", async () => {
    const database = fakeClient({ first: [] });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("invite");
    expect(database.calls).toHaveLength(1);
  });

  it("asks for the next page from the last photograph's posted time and id, and joins pages without duplicates", async () => {
    const first = cards(0, PHOTO_PAGE_SIZE);
    const lastOfFirst = first[first.length - 1];
    if (!lastOfFirst) throw new Error("no first page");
    // The second page repeats the first page's last photograph, as if it had been read twice.
    const database = fakeClient({ first, [lastOfFirst.id]: [lastOfFirst, ...cards(PHOTO_PAGE_SIZE, 2)] });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 2));
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, PHOTO_PAGE_SIZE + 2)));
    const paged = database.calls.find((call) => call.args.p_cursor_id === lastOfFirst.id);
    expect(paged?.args).toMatchObject({ p_cursor_created_at: lastOfFirst.created_at, p_cursor_id: lastOfFirst.id });
  });

  it("detects the end of the Feed: a short page, or an empty page after a full one, offers no more", async () => {
    const short = fakeClient({ first: cards(0, 2) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(short.client) });
    await waitFor(() => expect(result.current.tiles).toHaveLength(2));
    expect(result.current.canLoadMore).toBe(false);

    const first = cards(0, PHOTO_PAGE_SIZE);
    const full = fakeClient({ first });
    const feed = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(full.client) });
    await waitFor(() => expect(feed.result.current.canLoadMore).toBe(true));
    act(() => feed.result.current.loadMore());
    await waitFor(() => expect(full.calls.some((call) => call.args.p_cursor_id != null)).toBe(true));
    await waitFor(() => expect(feed.result.current.loading).toBe(false));
    expect(feed.result.current.canLoadMore).toBe(false);
    expect(ids(feed.result.current.tiles)).toEqual(ids(first));
  });

  it("reads a Batch page as the Feed filtered to that year, and asks nothing more while it has photographs", async () => {
    const database = fakeClient({ first: cards(0, 1) }, cards(0, 1));
    const { result } = renderHook(() => useArchive(1998, 1998), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.tiles).toHaveLength(1));
    expect(database.calls).toHaveLength(1);
    expect(database.calls[0]).toMatchObject({ fn: "feed_photos", args: { p_batch: 1998 } });
    expect(result.current.presentation.mode).toBe("browse");
  });

  it("tells an empty Batch page from an empty archive with one more call, made only because the page was empty", async () => {
    const database = fakeClient({ first: cards(0, 2) }, []);
    const { result } = renderHook(() => useArchive(1980, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("filtered-empty");
    expect(database.calls.map((call) => call.args.p_batch ?? null)).toEqual([1980, null]);
  });

  it("is the invitation when the Batch page is empty because the whole archive is", async () => {
    const database = fakeClient({ first: [] }, []);
    const { result } = renderHook(() => useArchive(1980, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.blocked).toBeNull());
    expect(result.current.presentation.mode).toBe("invite");
  });

  it("waits, without showing an empty page, until it knows which kind of empty a filtered page is", async () => {
    const database = fakeClient({ first: cards(0, 2) }, []);
    const { result } = renderHook(() => useArchive(1980, null), { wrapper: wrapper(database.client) });
    expect(result.current.blocked).toBe("loading");
    await waitFor(() => expect(result.current.blocked).toBeNull());
  });

  it("says the Feed could not be read when the call fails, with the content file's words", async () => {
    const database = fakeClient({ first: [] }, "fails");
    const { result } = renderHook(() => useArchive(1980, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.blocked).toBe("error"));
    expect(result.current.error).toBe(copy.archive.loadFailed);
  });
});
