import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { UploadDoorContext } from "@/components/upload-door";
import { makeQueryClient } from "@/lib/query-client";
import { fakeFeed } from "@/screen-test/fake-feed";
import { fakeUploadDoor } from "@/screen-test/fake-upload-door";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { QueryClientProvider } from "@tanstack/react-query";
import { useArchive } from "./use-archive";

const NEW = cardId(900);
const LATER = cardId(800);
const first = Array.from({ length: PHOTO_PAGE_SIZE }, (_, index) => photoCard(cardId(index + 1)));

beforeEach(() => window.history.replaceState(null, ""));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The Feed as it is on screen, then the news that something was added, as the member layout hands it down.
async function open() {
  let newest = first;
  const server = fakeFeed(({ cursor }) => (cursor ? [photoCard(LATER)] : newest));
  const queries = makeQueryClient();
  const { door } = fakeUploadDoor();
  let added = 0;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <UploadDoorContext.Provider value={{ ...door, added }}>
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={{} as CoreClient}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    </UploadDoorContext.Provider>
  );
  const view = renderHook(() => useArchive(undefined, null), { wrapper });
  await waitFor(() => expect(view.result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE));
  const add = async () => {
    newest = [photoCard(NEW), ...first];
    added += 1;
    view.rerender();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
  };
  return { ...view, add, readings: () => server.asked.filter((page) => page.cursor == null).length };
}

describe("the Feed when photographs have been added", () => {
  it("reads the newest page again and shows them at the top", async () => {
    const { result, add, readings } = await open();
    await add();
    expect(readings()).toBe(2);
    expect(result.current.tiles[0]!.id).toBe(NEW);
  });

  it("goes back to the newest page if the member had loaded more and is at the top", async () => {
    const { result, add } = await open();
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(PHOTO_PAGE_SIZE + 1));
    await add();
    expect(result.current.tiles[0]!.id).toBe(NEW);
    expect(result.current.tiles.map((tile) => tile.id)).not.toContain(LATER);
  });

  it("leaves the list alone for somebody who has scrolled down", async () => {
    const { add, readings } = await open();
    vi.spyOn(window, "scrollY", "get").mockReturnValue(5000);
    await add();
    expect(readings()).toBe(1);
  });

  it("leaves the list alone for somebody who is looking at a photograph, which could go from under them", async () => {
    const { result, add, readings } = await open();
    act(() => result.current.openPhotograph(cardId(1)));
    await add();
    expect(result.current.openPhoto?.id).toBe(cardId(1));
    expect(readings()).toBe(1);
  });
});
