import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { FormEvent, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LISTS_FRESH_MS } from "@ajinkyans/core";
import { SupabaseContext } from "@/components/providers-context";
import { makeQueryClient, queryClient } from "@/lib/query-client";
import { FEED_PATH } from "@ajinkyans/core/client";
import { fakeFeed } from "@/screen-test/fake-feed";
import { fakeSupabase } from "@/screen-test/fake-supabase";
import { useArchive } from "./use-archive";
import { useDeletePhoto } from "./use-photo-actions";
import { useProfileForm } from "./use-profile";
import { useShareLinks } from "./use-share-links";

// A list read in the last minute is shown again without asking. That only holds while nothing the member did has changed it:
// each action that changes a list must make the next look at it a fresh one.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const PHOTO = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const PROFILE = { id: "m1", username: "Asha", school_number: "1204" } as never;

let queries: QueryClient;
let database: ReturnType<typeof fakeSupabase>;
let feed: ReturnType<typeof fakeFeed>;
const reads = () => feed.asked.length;
// The Feed's own requests go on being answered as before; any other call to the server gets this.
const serverSays = (init?: ResponseInit) => vi.stubGlobal("fetch", (path: string) => (path.startsWith(FEED_PATH) ? feed.fetched(path) : Promise.resolve(Response.json({}, init))));

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queries}>
      <SupabaseContext.Provider value={database.client}>{children}</SupabaseContext.Provider>
    </QueryClientProvider>
  );
}

// Opens the Feed, waits for its list, and leaves again, as a member going from tab to tab does.
async function visitFeed() {
  const screen = renderHook(() => useArchive(undefined, null), { wrapper: Providers });
  await waitFor(() => expect(screen.result.current.blocked).toBeNull());
  await waitFor(() => expect(queries.isFetching()).toBe(0));
  screen.unmount();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  queries = makeQueryClient();
  database = fakeSupabase();
  feed = fakeFeed(() => []);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lists kept in memory", () => {
  it("are not asked for again inside a minute, and are after it", async () => {
    expect(LISTS_FRESH_MS).toBe(60_000);
    await visitFeed();
    vi.setSystemTime(Date.now() + LISTS_FRESH_MS - 1);
    await visitFeed();
    expect(reads()).toBe(1);
    vi.setSystemTime(Date.now() + 1);
    await visitFeed();
    expect(reads()).toBe(2);
  });

  it("are read again after a photograph is removed", async () => {
    serverSays();
    await visitFeed();
    const { result } = renderHook(() => useDeletePhoto(PHOTO, vi.fn()), { wrapper: Providers });
    await act(() => result.current.remove());
    await visitFeed();
    expect(reads()).toBe(2);
  });

  it("are left alone when the removal is refused", async () => {
    serverSays({ status: 403 });
    await visitFeed();
    const { result } = renderHook(() => useDeletePhoto(PHOTO, vi.fn()), { wrapper: Providers });
    await act(() => result.current.remove());
    await visitFeed();
    expect(reads()).toBe(1);
  });

  it("are read again after the member changes their name, which each of their cards carries", async () => {
    const updated = { update: () => ({ eq: async () => ({ error: null }) }) };
    database.client.from = (() => updated) as never;
    await visitFeed();
    const { result } = renderHook(() => useProfileForm("edit", PROFILE), { wrapper: Providers });
    const form = document.createElement("form");
    for (const [name, value] of Object.entries({ username: "Asha P", passoutYear: "1998" })) {
      const input = document.createElement("input");
      Object.assign(input, { name, value });
      form.appendChild(input);
    }
    await act(() => result.current.onSubmit({ preventDefault: vi.fn(), currentTarget: form } as unknown as FormEvent<HTMLFormElement>));
    expect(result.current.error).toBeNull();
    await visitFeed();
    expect(reads()).toBe(2);
  });

  it("do not include the family links that still work: Settings always asks, so one just made is there to revoke", async () => {
    const fetched = vi.fn(async () => Response.json({ links: [] }));
    vi.stubGlobal("fetch", fetched);
    for (let visit = 1; visit <= 2; visit += 1) {
      const settings = renderHook(() => useShareLinks(), { wrapper: Providers });
      await waitFor(() => expect(fetched).toHaveBeenCalledTimes(visit));
      await waitFor(() => expect(queries.isFetching()).toBe(0));
      settings.unmount();
    }
  });
});

describe("where lists are kept", () => {
  it("is one memory for the whole visit in a browser", () => {
    expect(queryClient()).toBe(queryClient());
  });

  it("is a new, empty memory for every page the server draws, so no member's list can meet another's", () => {
    vi.stubGlobal("window", undefined);
    expect(queryClient()).not.toBe(queryClient());
  });
});
