import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, withProviders } from "@/screen-test/fake-supabase";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { useDeletePhoto, useDeletePost } from "./use-photo-actions";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() }, Toaster: () => null }));
let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const fetchMock = vi.fn();

beforeEach(() => {
  photos = fakeDevicePhotos();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function remove(status: number, onRemoved?: () => void) {
  fetchMock.mockResolvedValue(Response.json({}, { status }));
  const { result } = renderHook(() => useDeletePhoto(photoId, onRemoved), { wrapper: withProviders(fakeSupabase().client).Providers });
  await act(() => result.current.remove());
}

describe("removing a photograph", () => {
  it("takes it off the device too, from its own page and from the viewer", async () => {
    await remove(200);
    await remove(200, vi.fn());
    expect(photos.forget.mock.calls).toEqual([[photoId], [photoId]]);
  });

  it("leaves it on the device when the server refused", async () => {
    await remove(403);
    expect(photos.forget).not.toHaveBeenCalled();
    expect(photos.clear).not.toHaveBeenCalled();
  });

  it("wipes the device when the server says the session has ended", async () => {
    await remove(401);
    expect(photos.clear).toHaveBeenCalledTimes(1);
  });
});

describe("removing a post", () => {
  const other = "7d3f5a52-0c2e-4f6e-9a55-000000000002";
  async function removePost(status: number, body: object = {}) {
    fetchMock.mockReset().mockResolvedValue(Response.json(body, { status }));
    const onRemoved = vi.fn();
    const { result } = renderHook(() => useDeletePost({ id: "post-1", count: 2, photoIds: [photoId, other], onRemoved }), {
      wrapper: withProviders(fakeSupabase().client).Providers,
    });
    await act(() => result.current.remove());
    return onRemoved;
  }

  it("asks the server once for the whole post, and takes every photograph of it off the device", async () => {
    const onRemoved = await removePost(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/posts/post-1/delete");
    expect(photos.forget.mock.calls).toEqual([[photoId], [other]]);
    expect(onRemoved).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenLastCalledWith(copy.post.removed);
  });

  it("keeps everything where it is, and says why, when the server refused", async () => {
    const onRemoved = await removePost(403, { error: "Not yours" });
    expect(onRemoved).not.toHaveBeenCalled();
    expect(photos.forget).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenLastCalledWith("Not yours");
  });
});
