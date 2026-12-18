import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { useUpload } from "./use-upload";
import { form, photo, stubUploadEnvironment, submitEvent } from "./upload-hook-fixtures";

// What the page does around the hook: sign-in, navigation, toasts, the bot check and the picture shrinker.
// Everything else (selection, queue, retry, outcome) is the real code, so this pins how useUpload behaves
// as seen from the form. It must pass unchanged before and after the hook is split into queue and submit.
const router = { push: vi.fn(), refresh: vi.fn() };
const toastError = vi.fn();
const toastSuccess = vi.fn();
const getSession = vi.fn(async () => ({ data: { session: { access_token: "member-token" } } }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({
  toast: Object.assign((message: string) => message, {
    error: (message: string) => toastError(message),
    success: (message: string) => toastSuccess(message),
  }),
}));
vi.mock("@/components/providers", () => ({ useSupabase: () => ({ auth: { getSession } }) }));
vi.mock("./image-codec", () => ({ shrinkImage: vi.fn() }));
vi.mock("./share-batch", () => ({ offerBatchShare: vi.fn() }));
vi.mock("./upload-token", () => ({
  createTokenPool: () => ({ nextToken: async () => "bot-check-token", begin: vi.fn(), end: vi.fn(), onReady: vi.fn(), onToken: vi.fn() }),
  tokenSlots: () => [{ onToken: vi.fn(), onReady: vi.fn(), appearance: undefined }],
}));

let env: ReturnType<typeof stubUploadEnvironment>;
let failNames: string[];

beforeEach(() => {
  failNames = [];
  env = stubUploadEnvironment(() => failNames);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function ready(files: File[]) {
  const hook = renderHook(() => useUpload("site-key"));
  act(() => hook.result.current.turnstileSlots[0]?.onReady({ execute: vi.fn(), reset: vi.fn() }));
  act(() => hook.result.current.onFiles(files));
  return hook;
}

describe("useUpload", () => {
  it("lists each chosen photograph, in order, with a preview address and the submit label", async () => {
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    expect(result.current.previews.map((item) => [item.name, item.previewUrl, item.status])).toEqual([
      ["a.jpg", "blob:photo-1", "idle"],
      ["b.jpg", "blob:photo-2", "idle"],
    ]);
    expect(result.current.submitLabel).toBe(copy.upload.submit);
    expect(result.current.submitEnabled).toBe(true);
    expect(result.current.progress).toBeNull();
  });

  it("is not ready to send until the bot check widget is ready and a photograph is chosen", async () => {
    const hook = renderHook(() => useUpload("site-key"));
    act(() => hook.result.current.onFiles([photo("a.jpg")]));
    expect(hook.result.current.submitEnabled).toBe(false);
    act(() => hook.result.current.turnstileSlots[0]?.onReady({ execute: vi.fn(), reset: vi.fn() }));
    expect(hook.result.current.submitEnabled).toBe(true);
  });

  it("removes a photograph and lets go of its preview address", async () => {
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    act(() => result.current.onRemove(result.current.previews[0]!.id));
    expect(result.current.previews.map((item) => item.name)).toEqual(["b.jpg"]);
    expect(env.revoked).toEqual(["blob:photo-1"]);
  });

  it("never gives a removed photograph's id to a later one", async () => {
    const { result } = await ready([photo("a.jpg")]);
    const first = result.current.previews[0]!.id;
    act(() => result.current.onRemove(first));
    act(() => result.current.onFiles([photo("c.jpg")]));
    expect(result.current.previews[0]!.id).not.toBe(first);
  });

  it("sends every photograph with its own key and bot-check token, then shows the outcome and goes to the archive", async () => {
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.sent.map((item) => item.name).sort()).toEqual(["a.jpg", "b.jpg"]);
    expect(new Set(env.sent.map((item) => item.key)).size).toBe(2);
    expect(env.sent.every((item) => item.token === "bot-check-token" && item.batchYear === "2001")).toBe(true);
    expect(env.sent.every((item) => item.authorization === "Bearer member-token")).toBe(true);
    expect(toastSuccess).toHaveBeenCalledWith(copy.upload.addedManyArchive(2));
    expect(router.push).toHaveBeenCalledWith("/archive");
    expect(router.refresh).toHaveBeenCalled();
    expect(result.current.previews).toEqual([]);
    expect(result.current.picker).toBe(1);
    expect(result.current.busy).toBe(false);
    expect(env.revoked.sort()).toEqual(["blob:photo-1", "blob:photo-2"]);
  });

  it("opens the single photograph's own page when exactly one was added", async () => {
    const { result } = await ready([photo("a.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(router.push).toHaveBeenCalledWith("/photo/saved-a.jpg");
  });

  it("keeps the failed photograph, says so, and on retry sends only it, under the same key", async () => {
    failNames = ["b.jpg"];
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(toastError).toHaveBeenCalledWith(copy.upload.notAdded(1) + " " + copy.upload.keptAdded(1) + " " + copy.upload.retryHint);
    expect(router.push).not.toHaveBeenCalled();
    expect(result.current.previews.map((item) => [item.name, item.status])).toEqual([
      ["a.jpg", "done"],
      ["b.jpg", "error"],
    ]);
    expect(result.current.submitLabel).toBe(copy.upload.retry(1));
    const firstKey = env.sent.find((item) => item.name === "b.jpg")!.key;

    failNames = [];
    env.sent.length = 0;
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.sent.map((item) => [item.name, item.key])).toEqual([["b.jpg", firstKey]]);
    expect(router.push).toHaveBeenCalledWith("/archive");
    expect(result.current.previews).toEqual([]);
  });

  it("finishes without sending again when the only photograph left to send is removed", async () => {
    failNames = ["b.jpg"];
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    env.sent.length = 0;
    act(() => result.current.onRemove(result.current.previews.find((item) => item.name === "b.jpg")!.id));
    expect(env.sent).toEqual([]);
    expect(toastSuccess).toHaveBeenCalledWith(copy.upload.addedArchive);
    expect(router.push).toHaveBeenCalled();
  });

  it("says the bot check is missing, and sends nothing, when there is no site key", async () => {
    const hook = renderHook(() => useUpload(""));
    act(() => hook.result.current.onFiles([photo("a.jpg")]));
    await act(() => hook.result.current.onSubmit(submitEvent(form())));
    expect(toastError).toHaveBeenCalledWith(copy.turnstile.missing);
    expect(env.sent).toEqual([]);
  });

  it("asks for a photograph when the form is sent with none chosen", async () => {
    const { result } = await ready([]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(toastError).toHaveBeenCalledWith(copy.upload.choose);
    expect(env.sent).toEqual([]);
  });

  it("ignores new files and removals while a send is in progress", async () => {
    const { result } = await ready([photo("a.jpg")]);
    let release: () => void = () => undefined;
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise((resolve) => { release = () => resolve({ ok: true, json: async () => ({ id: "x", moderation: "clear" }) } as Response); }),
    );
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.onSubmit(submitEvent(form()));
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.submitLabel).toBe(copy.upload.busy);
    act(() => result.current.onFiles([photo("late.jpg")]));
    act(() => result.current.onRemove(result.current.previews[0]!.id));
    expect(result.current.previews.map((item) => item.name)).toEqual(["a.jpg"]);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await act(async () => {
      release();
      await pending;
    });
    expect(result.current.busy).toBe(false);
  });
});
