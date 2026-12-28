import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, withProviders } from "@/screen-test/fake-supabase";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { told } from "@/screen-test/fake-diagnostics";
import { useDeletePhoto, useDeletePost, useTagPhoto } from "./use-photo-actions";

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
    expect(photos.clearOnSignOut).not.toHaveBeenCalled();
  });

  it("wipes the device when the server says the session has ended", async () => {
    await remove(401);
    expect(photos.clearOnSignOut).toHaveBeenCalledTimes(1);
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

describe("tagging a photograph", () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  const onTagged = vi.fn();
  async function submit(answer: () => Promise<Response>) {
    onTagged.mockClear();
    fetchMock.mockReset().mockImplementation(answer);
    const form = document.createElement("form");
    form.innerHTML = '<input name="schoolNumbers" value="">';
    (form.elements[0] as HTMLInputElement).value = "1204, 1188";
    const { result } = renderHook(() => useTagPhoto(photoId, [], onTagged), { wrapper: withProviders(fakeSupabase().client).Providers });
    await act(() => result.current.onSubmit({ preventDefault: vi.fn(), currentTarget: form } as unknown as React.FormEvent<HTMLFormElement>));
    return { typed: (form.elements[0] as HTMLInputElement).value, busy: result.current.busy };
  }

  it.each([
    [["1188"], ["1204"]],
    [["1188", "1204"], []],
    [[], ["1188", "1204"]],
  ])("says exactly what was saved (%j) and what was skipped (%j)", async (saved, skipped) => {
    const { typed } = await submit(async () => Response.json({ saved, skipped }));
    expect(toast.success).toHaveBeenCalledWith(copy.photo.tagResult(saved, skipped));
    expect(toast.error).not.toHaveBeenCalled();
    expect(typed).toBe("");
    // The list reads this photograph again, also when somebody else had tagged a number first.
    expect(onTagged).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the server refused, in its own words", async () => Response.json({ error: "Full" }, { status: 400 }), "Full"],
    ["a block page came back", async () => new Response("<html>blocked</html>", { status: 429 }), copy.photo.tagFailed],
    ["an answer that says nothing of what was saved", async () => new Response("<html></html>"), copy.photo.tagFailed],
    ["the connection dropped", async () => Promise.reject(new TypeError("Failed to fetch")), copy.photo.tagFailed],
  ])("never fails silently: %s", async (_case, answer, words) => {
    const { typed, busy } = await submit(answer);
    expect(toast.error).toHaveBeenCalledWith(words);
    expect(toast.success).not.toHaveBeenCalled();
    // What was typed stays, to send again.
    expect(typed).toBe("1204, 1188");
    expect(onTagged).not.toHaveBeenCalled();
    expect(busy).toBe(false);
  });

  it("reports a request that got no answer it could read, and leaves a refusal to the server, which knows why", async () => {
    const dropped = new TypeError("Failed to fetch");
    await submit(async () => Promise.reject(dropped));
    expect(told.reports).toEqual([{ area: "tags", step: "request", error: dropped }]);
    expect(told.crumbs).toEqual(["tagsSent"]);
    told.forget();
    await submit(async () => Response.json({ error: "Full" }, { status: 400 }));
    expect(told.reports).toEqual([]);
  });
});
