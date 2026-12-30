import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LISTS_FRESH_MS } from "@ajinkyans/core";
import { ProfileEditForm } from "@/components/profile-edit-form";
import { SupabaseContext } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { makeQueryClient, queryClient } from "@/lib/query-client";
import { FEED_PATH, photoFiltersKey } from "@ajinkyans/core/client";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeFeed } from "@/screen-test/fake-feed";
import { fakeSupabase } from "@/screen-test/fake-supabase";
import { useArchive } from "./use-archive";
import { useDeletePhoto } from "./use-photo-actions";
import { useShareLinks } from "./use-share-links";

// A list read in the last minute is shown again without asking. That only holds while nothing the member did has changed it:
// each action that changes a list must make the next look at it a fresh one.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const PHOTO = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const PROFILE = { id: "m1", username: "Asha", school_number: "1204", passout_year: 1998 } as never;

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

describe("the one memory of a visit", () => {
  it("is watched, so a photograph that a list no longer has is wiped from the phone", () => {
    const key = photoFiltersKey({});
    const post = { id: "p1", created_at: "2026-12-01T00:00:00+00:00", photo_count: 1, photos: [{ id: PHOTO }] };
    for (const posts of [[post], []]) queryClient().setQueryData(key, posts);
    expect(photos.forget.mock.calls).toEqual([[PHOTO]]);
    queryClient().removeQueries({ queryKey: key });
  });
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
    database = fakeSupabase({ profiles: {} });
    await visitFeed();
    render(<ProfileEditForm profile={PROFILE} />, { wrapper: Providers });
    await userEvent.type(screen.getByLabelText(copy.profile.username), " P");
    await userEvent.click(screen.getByRole("button", { name: copy.profile.save }));
    await waitFor(() => expect(screen.queryByRole("button", { name: copy.profile.save })).not.toBeInTheDocument());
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
