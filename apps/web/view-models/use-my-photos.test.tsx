import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { useMyPhotos } from "./use-my-photos";

const owner = { id: "11111111-1111-4111-8111-111111111111", username: "Ravi Patil", schoolNumber: "1204" };

function row(index: number, status = "clear") {
  const second = String(59 - (index % 60)).padStart(2, "0");
  const minute = String(59 - Math.floor(index / 60)).padStart(2, "0");
  return {
    id: `7d3f5a52-0c2e-4f6e-9a55-${String(index).padStart(12, "0")}`,
    uploader_id: owner.id,
    capture_year: null,
    capture_on: null,
    decade: null,
    batch_year: null,
    house: null,
    occasion: null,
    occasion_note: null,
    created_at: `2026-12-18T10:${minute}:${second}+00:00`,
    updated_at: null,
    width: null,
    height: null,
    moderation_status: status,
  };
}

// Answers each read with the next page it was given, and keeps the filters each read asked for.
function fakeClient(pages: unknown[][]) {
  const asked: string[] = [];
  let read = 0;
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "order", "limit"]) builder[method] = () => builder;
  builder.or = (filter: string) => {
    asked.push(filter);
    return builder;
  };
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: pages[read++] ?? [], error: null });
  return { client: { from: () => builder } as unknown as CoreClient, asked, reads: () => read };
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

const tiles = (groups: { tiles: { id: string; held: boolean }[] }[]) => groups.flatMap((group) => group.tiles);

describe("useMyPhotos", () => {
  it("loads the member's own photographs, newest first, as one group with no year heading", async () => {
    const database = fakeClient([[row(0), row(1)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.groups).toHaveLength(1);
    expect(tiles(result.current.groups).map((tile) => tile.id)).toEqual([row(0).id, row(1).id]);
    expect(result.current.empty).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("marks held photographs, and only those", async () => {
    const database = fakeClient([[row(0, "pending"), row(1), row(2, "quarantined")]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(tiles(result.current.groups).map((tile) => tile.held)).toEqual([true, false, true]);
  });

  it("offers more only after a full page, and pages from the last card it holds", async () => {
    const first = Array.from({ length: PHOTO_PAGE_SIZE }, (_, index) => row(index));
    const database = fakeClient([first, [row(PHOTO_PAGE_SIZE)]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.canLoadMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(tiles(result.current.groups)).toHaveLength(PHOTO_PAGE_SIZE + 1));
    const last = first.at(-1)!;
    expect(database.asked).toEqual([`created_at.lt."${last.created_at}",and(created_at.eq."${last.created_at}",id.lt.${last.id})`]);
    expect(result.current.canLoadMore).toBe(false);
  });

  it("says when the member has no photographs yet", async () => {
    const database = fakeClient([[]]);
    const { result } = renderHook(() => useMyPhotos(owner), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.empty).toBe(true);
    expect(result.current.groups).toEqual([]);
  });

  it("returns nothing, and reads nothing, without a session", () => {
    const database = fakeClient([[row(0)]]);
    for (const [client, member] of [
      [null, owner],
      [database.client, null],
    ] as const) {
      const { result } = renderHook(() => useMyPhotos(member), { wrapper: wrapper(client) });
      expect(result.current.groups).toEqual([]);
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
    await waitFor(() => expect(tiles(result.current.groups).map((tile) => tile.id)).toEqual([row(5).id, row(0).id, row(1).id]));
  });
});
