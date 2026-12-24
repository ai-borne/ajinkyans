import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, withProviders } from "@/screen-test/fake-supabase";
import { useDeletePhoto } from "./use-photo-actions";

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
    expect(photos.wipe).not.toHaveBeenCalled();
  });

  it("wipes the device when the server says the session has ended", async () => {
    await remove(401);
    expect(photos.wipe).toHaveBeenCalledTimes(1);
  });
});
