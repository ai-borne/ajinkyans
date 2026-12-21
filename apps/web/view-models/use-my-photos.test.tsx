import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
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

// Answers each call to feed_photos with the next page it was given, and keeps the arguments each call was sent. Reading a
// table, or calling any other function, fails the test: Me is one call.
function fakeClient(pages: unknown[][]) {
  const asked: Record<string, unknown>[] = [];
  let read = 0;
  const client = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      if (fn !== "feed_photos") return Promise.reject(new Error(`Me must not call ${fn}`));
      asked.push(args);
      return Promise.resolve({ data: pages[read++] ?? [], error: null });
    },
    from: () => {
      throw new Error("Me reads no table");
    },
  } as unknown as CoreClient;
  return { client, asked, reads: () => read };
}

function wrapper(client: CoreClient | null) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  };
}


describe("useMyPhotos", () => {
  it("loads the member's own photographs, newest first, as one list of tiles", async () => {
    const database = fakeClient([[row(0), row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tiles).toHaveLength(2);
    expect(result.current.tiles.map((tile) => tile.id)).toEqual([row(0).id, row(1).id]);
    expect(result.current.empty).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("shows each photograph's likes and tags from the same call, and asks for nothing else", async () => {
    const liked = { ...row(0), like_count: 4, liked_by_me: true, tagged_usernames: ["Asha"] };
    const database = fakeClient([[liked, row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.likes.viewOf(liked.id)).toEqual({ liked: true, count: 4 });
    expect(result.current.tiles[0]?.photo.tagged_usernames).toEqual(["Asha"]);
    expect(database.reads()).toBe(1);
  });

  it("marks held photographs, and only those", async () => {
    const database = fakeClient([[row(0, "pending"), row(1), row(2, "quarantined")]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tiles.map((tile) => tile.held)).toEqual([true, false, true]);
  });

  it("offers more only after a full page, and pages from the last card it holds", async () => {
    const first = Array.from({ length: PHOTO_PAGE_SIZE }, (_, index) => row(index));
    const database = fakeClient([first, [row(PHOTO_PAGE_SIZE)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 1));
    const last = first.at(-1)!;
    expect(database.asked.map((args) => [args.p_uploader, args.p_cursor_created_at, args.p_cursor_id])).toEqual([
      [owner.id, null, null],
      [owner.id, last.created_at, last.id],
    ]);
    expect(result.current.canLoadMore).toBe(false);
  });

  it("says when the member has no photographs yet", async () => {
    const database = fakeClient([[]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.empty).toBe(true);
    expect(result.current.tiles).toEqual([]);
  });

  it("returns nothing, and reads nothing, without a session", () => {
    const database = fakeClient([[row(0)]]);
    for (const [client, member] of [
      [null, owner],
      [database.client, null],
    ] as const) {
      const { result } = renderHook(() => useMyPhotos(member), { wrapper: wrapper(client) });
      expect(result.current.tiles).toEqual([]);
      expect(result.current.loading).toBe(false);
      expect(result.current.canLoadMore).toBe(false);
    }
    expect(database.reads()).toBe(0);
  });

  it("opens a photograph in the viewer by its id, and starts over from the newest after a refresh", async () => {
    const database = fakeClient([[row(0), row(1)], [row(5), row(0), row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.openPhotograph(row(1).id));
    expect(result.current.openPhoto?.id).toBe(row(1).id);
    act(() => result.current.closePhotograph());
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.tiles.map((tile) => tile.id)).toEqual([row(5).id, row(0).id, row(1).id]));
  });
});
