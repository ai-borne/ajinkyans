import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseContext } from "@/components/providers-context";
import { makeQueryClient } from "@/lib/query-client";
import { fakeFeed } from "@/screen-test/fake-feed";
import { fakeSupabase } from "@/screen-test/fake-supabase";
import { useArchive } from "./use-archive";
import { useMemberTabs } from "./use-member-tabs";
import { useMyPhotos } from "./use-my-photos";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings" }));

const MEMBER = "11111111-1111-4111-8111-111111111111";
const YEAR = 1998;
let queries: QueryClient;
let client: ReturnType<typeof fakeSupabase>["client"] | null;
let feed: ReturnType<typeof fakeFeed>;

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queries}>
      <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
    </QueryClientProvider>
  );
}
const tap = (id: "feed" | "batch" | "me") => {
  const { result } = renderHook(() => useMemberTabs({ memberId: MEMBER, passoutYear: YEAR }), { wrapper: Providers });
  act(() => result.current.find((tab) => tab.id === id)!.onOpen());
};

beforeEach(() => {
  queries = makeQueryClient();
  client = fakeSupabase().client;
  feed = fakeFeed(() => []);
});
afterEach(() => vi.unstubAllGlobals());

// The page behind a tab takes a trip to the server, and its list another. Begun together, they are one wait and not two.
describe("a tap on a tab", () => {
  it.each([
    ["feed", (): { loading: boolean } => useArchive(undefined, YEAR)],
    ["batch", (): { loading: boolean } => useArchive(YEAR, YEAR)],
    ["me", (): { loading: boolean } => useMyPhotos({ id: MEMBER })],
  ] as const)("begins reading the list of %s before its screen is there, and the screen does not ask for it again", async (id, screen) => {
    tap(id);
    await waitFor(() => expect(feed.asked).toHaveLength(1));
    const { result } = renderHook(screen, { wrapper: Providers });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(feed.asked).toHaveLength(1);
  });

  it("asks for nothing when the list was read a moment ago", async () => {
    tap("batch");
    await waitFor(() => expect(queries.isFetching()).toBe(0));
    tap("batch");
    expect(feed.asked).toHaveLength(1);
  });

  it("asks for nothing without a session to ask with", () => {
    client = null;
    tap("feed");
    expect(feed.fetched).not.toHaveBeenCalled();
  });
});
