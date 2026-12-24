import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryOptions } from "@tanstack/react-query";
import type { FeedPost } from "@ajinkyans/core/client";
import { withProviders } from "@/screen-test/fake-supabase";
import { useFetchAhead } from "./use-fetch-ahead";

const world = vi.hoisted(() => ({ now: { offline: false, savesData: false, slow: false } }));
vi.mock("@/lib/connection", async (original) => ({ ...(await original<typeof import("@/lib/connection")>()), connection: () => world.now }));

const read = vi.fn(async (): Promise<FeedPost[]> => []);
const pageOf = (name: string) => queryOptions({ queryKey: ["photos", name], queryFn: read });
// Two frames and a task: long enough for anything that waits for the page to be drawn.
const drawn = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

beforeEach(() => {
  world.now = { offline: false, savesData: false, slow: false };
  read.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("the next page, fetched before it is asked for", () => {
  it("is read once the page has been drawn, and only once", async () => {
    const { Providers, queries } = withProviders(null);
    const next = pageOf("second");
    const { rerender } = renderHook(() => useFetchAhead(next), { wrapper: Providers });
    expect(read).not.toHaveBeenCalled();
    await waitFor(() => expect(queries.getQueryData(next.queryKey)).toEqual([]));
    rerender();
    await drawn();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("is left until it is asked for when the member is offline, saving data or on a slow line", async () => {
    for (const reason of ["offline", "savesData", "slow"] as const) {
      world.now = { offline: false, savesData: false, slow: false, [reason]: true };
      const { Providers } = withProviders(null);
      const { unmount } = renderHook(() => useFetchAhead(pageOf(reason)), { wrapper: Providers });
      await drawn();
      unmount();
    }
    expect(read).not.toHaveBeenCalled();
  });

  it("is nothing when there is no next page, or the member has left before the page was drawn", async () => {
    const { Providers } = withProviders(null);
    renderHook(() => useFetchAhead(null), { wrapper: Providers });
    renderHook(() => useFetchAhead(pageOf("second")), { wrapper: Providers }).unmount();
    await drawn();
    expect(read).not.toHaveBeenCalled();
  });

  // Blocking a member marks every list as out of date. Their photographs must not flash up from a page read before that.
  it("is thrown away, not shown first, when something changed the lists after it was read", async () => {
    const { Providers, queries } = withProviders(null);
    const next = pageOf("second");
    const { result } = renderHook(() => useFetchAhead(next), { wrapper: Providers });
    await waitFor(() => expect(queries.getQueryData(next.queryKey)).toEqual([]));
    act(() => result.current());
    expect(queries.getQueryData(next.queryKey)).toEqual([]);
    await act(() => queries.invalidateQueries({ refetchType: "none" }));
    act(() => result.current());
    expect(queries.getQueryData(next.queryKey)).toBeUndefined();
  });
});
