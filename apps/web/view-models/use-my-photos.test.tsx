import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { makeQueryClient } from "@/lib/query-client";
import { fakeFeed } from "@/screen-test/fake-feed";
import { useMyPhotos } from "./use-my-photos";

const owner = { id: "11111111-1111-4111-8111-111111111111" };

function row(index: number, status = "clear") {
  const second = String(59 - (index % 60)).padStart(2, "0");
  const minute = String(59 - Math.floor(index / 60)).padStart(2, "0");
  return {
    id: `7d3f5a52-0c2e-4f6e-9a55-${String(index).padStart(12, "0")}`,
    uploader_id: owner.id,
    uploader_username: "Ravi Patil",
    uploader_school_number: "1204",
    tagged_usernames: [],
    like_count: 0,
    liked_by_me: false,
    capture_year: null,
    capture_on: null,
    decade: null,
    batch_year: null,
    house: null,
    occasion: null,
    occasion_note: null,
    created_at: `2026-12-18T10:${minute}:${second}+00:00`,
    updated_at: "2026-12-18T11:00:00+00:00",
    width: null,
    height: null,
    moderation_status: status,
  };
}

// Answers each request with the next page it was given, and keeps what was asked.
const fakeServer = (pages: unknown[][]) => fakeFeed((_, turn) => pages[turn] ?? []);
// Signed in, with nothing to read: Me comes from the app's own server, so a call to the database fails the test.
const signedIn = {} as CoreClient;

function wrapper(client: CoreClient | null, queries = makeQueryClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("useMyPhotos", () => {
  it("loads the member's own photographs, newest first, as one list of tiles", async () => {
    fakeServer([[row(0), row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tiles).toHaveLength(2);
    expect(result.current.tiles.map((tile) => tile.id)).toEqual([row(0).id, row(1).id]);
    expect(result.current.empty).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("shows each photograph's likes and tags from the same call, and asks for nothing else", async () => {
    const liked = { ...row(0), like_count: 4, liked_by_me: true, tagged_usernames: ["Asha"] };
    const server = fakeServer([[liked, row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.likes.viewOf(liked.id)).toEqual({ liked: true, count: 4 });
    expect(result.current.tiles[0]?.photo.tagged_usernames).toEqual(["Asha"]);
    expect(server.asked).toHaveLength(1);
  });

  it("marks held photographs, and only those", async () => {
    fakeServer([[row(0, "pending"), row(1), row(2, "quarantined")]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tiles.map((tile) => tile.held)).toEqual([true, false, true]);
  });

  it("offers more only after a full page, and pages from the last card it holds", async () => {
    const first = Array.from({ length: PHOTO_PAGE_SIZE }, (_, index) => row(index));
    const server = fakeServer([first, [row(PHOTO_PAGE_SIZE)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 1));
    const last = first.at(-1)!;
    expect(server.asked.map(({ mine, cursor }) => [mine, cursor])).toEqual([
      [true, null],
      [true, { createdAt: last.created_at, id: last.id }],
    ]);
    expect(result.current.canLoadMore).toBe(false);
  });

  it("says when the member has no photographs yet", async () => {
    fakeServer([[]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.empty).toBe(true);
    expect(result.current.tiles).toEqual([]);
  });

  it("returns nothing, and reads nothing, without a session", () => {
    const server = fakeServer([[row(0)]]);
    for (const [client, member] of [
      [null, owner],
      [signedIn, null],
    ] as const) {
      const { result } = renderHook(() => useMyPhotos(member), { wrapper: wrapper(client) });
      expect(result.current.tiles).toEqual([]);
      expect(result.current.loading).toBe(false);
      expect(result.current.canLoadMore).toBe(false);
    }
    expect(server.asked).toHaveLength(0);
  });

  it("opens a photograph in the viewer by its id, and starts over from the newest after a refresh", async () => {
    fakeServer([[row(0), row(1)], [row(5), row(0), row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.openPhotograph(row(1).id));
    expect(result.current.openPhoto?.id).toBe(row(1).id);
    act(() => result.current.closePhotograph());
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.tiles.map((tile) => tile.id)).toEqual([row(5).id, row(0).id, row(1).id]));
  });

  it("has its next page fetched ahead, still the member's own, so Load more shows it at once", async () => {
    const page = (from: number) => Array.from({ length: PHOTO_PAGE_SIZE }, (_, index) => row(from + index));
    const server = fakeServer([page(0), page(PHOTO_PAGE_SIZE).slice(0, 3)]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn) });
    await waitFor(() => expect(server.asked).toHaveLength(2));
    expect(server.asked[1]).toMatchObject({ mine: true, cursor: { id: row(PHOTO_PAGE_SIZE - 1).id } });
    await act(async () => undefined);
    act(() => result.current.loadMore());
    expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 3);
  });

  it("keeps the photographs shown when the next page fails, and asks for that page again when pressed", async () => {
    const first = Array.from({ length: PHOTO_PAGE_SIZE }, (_, index) => row(index));
    let down = true;
    const server = fakeFeed(({ cursor }) => (!cursor ? first : down ? "fails" : [row(PHOTO_PAGE_SIZE)]));
    const queries = makeQueryClient();
    queries.setDefaultOptions({ queries: { ...queries.getDefaultOptions().queries, retry: false } });
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(signedIn, queries) });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.moreFailed).toBe(true));
    expect(result.current).toMatchObject({ error: null, empty: false, canLoadMore: true });
    expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE);
    down = false;
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 1));
    expect(server.asked.at(-1)?.cursor?.id).toBe(first.at(-1)!.id);
  });
});
