import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useReview } from "./use-review";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const plain = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const reported = "7d3f5a52-0c2e-4f6e-9a55-000000000002";
const heldRow = (id: string) => ({ id, uploader_id: "u1", uploader_username: "Meera", capture_on: null, capture_year: 1997, moderation_status: "quarantined" });
const fetchMock = vi.fn();

function ready(holds: FakeAnswer = { data: [{ photo_id: reported }] }) {
  const database = fakeSupabase({ photos: { data: [] }, photo_report_holds: holds }, { held_photos: { data: [heldRow(plain), heldRow(reported)] } });
  const { Providers, queries } = withProviders(database.client);
  const invalidate = vi.spyOn(queries, "invalidateQueries");
  const hook = renderHook(() => useReview(), { wrapper: Providers });
  return { database, invalidate, ...hook };
}

const answered = (status: number, body: object) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  photos = fakeDevicePhotos();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(answered(200, {}));
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("useReview: held photographs", () => {
  it("lists the held photographs and marks the ones reports held", async () => {
    const { result } = ready();
    await waitFor(() => expect(result.current.photos).toHaveLength(2));
    await waitFor(() => expect(result.current.heldByReports(reported)).toBe(true));
    expect(result.current.heldByReports(plain)).toBe(false);
  });

  it("marks none when the report holds cannot be read, and still lists every held photograph", async () => {
    const { result } = ready({ error: { message: "denied" } });
    await waitFor(() => expect(result.current.photos).toHaveLength(2));
    expect(result.current.heldByReports(reported)).toBe(false);
  });

  it("allows through the admins' route with the session's token, is busy meanwhile, then reads everything again", async () => {
    const answer = held<ReturnType<typeof answered>>();
    fetchMock.mockReturnValueOnce(answer.promise);
    const { invalidate, result } = ready();
    await waitFor(() => expect(result.current.photos).toHaveLength(2));
    let allowing: Promise<void> = Promise.resolve();
    act(() => {
      allowing = result.current.allow(plain);
    });
    await waitFor(() => expect(result.current.busyId).toBe(plain));
    await act(async () => {
      answer.release(answered(200, {}));
      await allowing;
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/photos/${plain}/allow`, { method: "POST", headers: { authorization: "Bearer member-token" } });
    expect(toast.success).toHaveBeenCalledWith(copy.review.allowed);
    expect(photos.forget).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalled();
    expect(result.current.busyId).toBeNull();
  });

  it("removes only after the admin confirms, and a cancel sends nothing", async () => {
    const { result } = ready();
    await waitFor(() => expect(result.current.photos).toHaveLength(2));
    await act(() => result.current.remove(plain));
    expect(fetchMock).not.toHaveBeenCalled();
    act(() => result.current.askRemove(plain));
    expect(result.current.confirmingRemove).toBe(plain);
    act(() => result.current.cancelRemove());
    expect(result.current.confirmingRemove).toBeNull();
    act(() => result.current.askRemove(plain));
    await act(() => result.current.remove(plain));
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/photos/${plain}/delete`, expect.objectContaining({ method: "POST" }));
    expect(toast.success).toHaveBeenCalledWith(copy.photo.removed);
    expect(photos.forget.mock.calls).toEqual([[plain]]);
    expect(result.current.confirmingRemove).toBeNull();
  });

  it("says why the route refused, or the content file's words when it gave no reason", async () => {
    const { result } = ready();
    await waitFor(() => expect(result.current.photos).toHaveLength(2));
    fetchMock.mockResolvedValueOnce(answered(403, { error: "Admins only" }));
    await act(() => result.current.allow(plain));
    expect(toast.error).toHaveBeenLastCalledWith("Admins only");
    fetchMock.mockResolvedValueOnce(answered(500, {}));
    await act(() => result.current.allow(plain));
    expect(toast.error).toHaveBeenLastCalledWith(copy.review.allowFailed);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
