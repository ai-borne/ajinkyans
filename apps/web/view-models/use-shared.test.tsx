import { act, renderHook, waitFor } from "@testing-library/react";
import { sharedImagePath, photoVersion } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { withProviders } from "@/screen-test/fake-supabase";
import { useShared } from "./use-shared";

// The family view's list: pages of one link's photographs from the shared list route, newest posted first, each picture
// from the shared view's own addresses. The browser holds no member session; its private cookie is all it sends.
const ids = Array.from({ length: 24 }, (_, n) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`);
const updatedAt = "2026-12-20T10:00:00.123456+00:00";
const card = (id: string, n: number) => ({
  id, uploader_id: "", uploader_username: "", uploader_school_number: "", capture_year: 1998, capture_on: null, decade: 1990,
  batch_year: 1998, house: null, occasion: null, occasion_note: null, created_at: `2026-12-${String(20 - (n % 10)).padStart(2, "0")}T10:00:00Z`,
  tagged_usernames: [], updated_at: updatedAt, width: 800, height: 600, held: false,
});
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (path: string) => {
    const page = String(path).includes("createdAt=") ? [card("7d3f5a52-0c2e-4f6e-9a55-999999999999", 1)] : ids.map(card);
    return new Response(JSON.stringify({ photos: page }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

function ready() {
  const { Providers } = withProviders(null);
  return renderHook(() => useShared(), { wrapper: Providers });
}

describe("useShared", () => {
  it("reads the first page with the browser's own cookie and shows each tile from the shared view's addresses", async () => {
    const { result } = ready();
    await waitFor(() => expect(result.current.tiles).toHaveLength(24));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/shared/photos?", { credentials: "include" });
    expect(result.current.tiles[0]?.url).toBe(sharedImagePath(ids[0]!, "thumb", photoVersion(updatedAt)));
    expect(result.current.imagesFor({ id: ids[0]!, updated_at: updatedAt }).display).toBe(sharedImagePath(ids[0]!, "display", photoVersion(updatedAt)));
    expect(result.current.canLoadMore).toBe(true);
  });

  it("asks for the next page after the last photograph's posted time and id, and keeps the first", async () => {
    const { result } = ready();
    await waitFor(() => expect(result.current.tiles).toHaveLength(24));
    const last = card(ids[23]!, 23);
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(25));
    const asked = String(fetchMock.mock.calls.at(-1)?.[0]);
    expect(new URL(asked, "https://x.test").searchParams.get("createdAt")).toBe(last.created_at);
    expect(new URL(asked, "https://x.test").searchParams.get("id")).toBe(last.id);
    expect(result.current.canLoadMore).toBe(false);
  });

  it("says the server's own sentence when it refuses, and the content file's when it gives none", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "That link is not current." }), { status: 401 }));
    const refused = ready();
    await waitFor(() => expect(refused.result.current.error).toBe("That link is not current."));
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    const failed = ready();
    await waitFor(() => expect(failed.result.current.error).toBe(copy.shared.failed));
  });

  it("keeps the photographs shown when the next page fails, and asks for that page again when pressed", async () => {
    const { result } = ready();
    await waitFor(() => expect(result.current.tiles).toHaveLength(24));
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.moreFailed).toBe(true));
    expect(result.current).toMatchObject({ error: null, canLoadMore: true });
    expect(result.current.tiles).toHaveLength(24);
    const failed = fetchMock.mock.calls.at(-1)?.[0];
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.tiles).toHaveLength(25));
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(failed);
    expect(result.current.moreFailed).toBe(false);
  });
});
