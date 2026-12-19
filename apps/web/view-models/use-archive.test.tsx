import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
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
  };
}
const cards = (from: number, count: number) => Array.from({ length: count }, (_, index) => card(from + index));

type Args = Record<string, unknown>;
const LIKE_SUMMARY = "photo_like_summary";

// Answers feed_photos with the page that follows the cursor it was sent, the like summary with nothing, and records
// every call it gets.
function fakeClient(pages: Record<string, ReturnType<typeof card>[]>) {
  const calls: { fn: string; args: Args }[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "in"]) builder[method] = () => builder;
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null });
  const client = {
    rpc: (fn: string, args: Args) => {
      calls.push({ fn, args });
      if (fn === LIKE_SUMMARY) return Promise.resolve({ data: [], error: null });
      return Promise.resolve({ data: pages[String(args.p_cursor_id ?? "first")] ?? [], error: null });
    },
    from: () => builder,
  } as unknown as CoreClient;
  return { client, calls };
}

function wrapper(client: CoreClient) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  };
}

const ids = (tiles: { id: string }[]) => tiles.map((tile) => tile.id);

describe("useArchive (the Feed)", () => {
  it("reads the Feed through feed_photos, newest posted first, with no capture-date cursor", async () => {
    const database = fakeClient({ first: cards(0, 3) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.tiles).toHaveLength(3));
    expect(ids(result.current.tiles)).toEqual(ids(cards(0, 3)));
    const reads = database.calls.filter((call) => call.fn !== LIKE_SUMMARY);
    expect(reads.every((call) => call.fn === "feed_photos")).toBe(true);
    expect(reads.every((call) => !("p_cursor_capture_on" in call.args))).toBe(true);
  });

  it("reads the likes for the photographs on screen in one summary call for the page", async () => {
    const database = fakeClient({ first: cards(0, 3) });
    const { result } = renderHook(() => useArchive(undefined, null), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(database.calls.filter((call) => call.fn === LIKE_SUMMARY)).toHaveLength(1));
    expect(database.calls.find((call) => call.fn === LIKE_SUMMARY)?.args).toEqual({ p_photo_ids: ids(cards(0, 3)) });
    expect(result.current.likes.viewOf(cards(0, 1)[0]!.id)).toEqual({ liked: false, count: null });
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

  it("reads a Batch page as the Feed filtered to that year", async () => {
    const database = fakeClient({ first: cards(0, 1) });
    const { result } = renderHook(() => useArchive(1998, 1998), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.tiles).toHaveLength(1));
    expect(database.calls.some((call) => call.args.p_batch === 1998 && call.fn === "feed_photos")).toBe(true);
  });
});
