import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import { useUpload } from "./use-upload";
import { withProviders } from "@/screen-test/fake-supabase";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent } from "./upload-hook-fixtures";

// The same setup as use-upload.test.tsx: the real hook, with only sign-in, navigation, messages, the bot check and
// the picture resizer replaced. This file covers what happens while a send is running, and dropped files.
const router = { push: vi.fn(), refresh: vi.fn() };
const toastError = vi.fn();
const getSession = vi.fn(async () => ({ data: { session: { access_token: "member-token" } } }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({
  toast: Object.assign((message: string) => message, { error: (message: string) => toastError(message) }),
}));
vi.mock("@/components/providers", () => ({ useSupabase: () => ({ auth: { getSession } }) }));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
vi.mock("./upload-token", () => ({
  createTokenPool: () => ({ nextToken: async () => "bot-check-token", begin: vi.fn(), end: vi.fn(), onReady: vi.fn(), onToken: vi.fn() }),
  tokenSlots: () => [{ onToken: vi.fn(), onReady: vi.fn() }],
}));

let env: ReturnType<typeof stubUploadEnvironment>;
let failNames: string[];
let opened: ReturnType<typeof vi.fn>;

beforeEach(() => {
  failNames = [];
  env = stubUploadEnvironment(() => failNames);
  vi.mocked(resizePhoto).mockImplementation(async (file) => copiesOf(file));
  opened = vi.fn();
  vi.stubGlobal("open", opened);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function ready(files: File[]) {
  const hook = renderHook(() => useUpload("site-key"), { wrapper: withProviders(null).Providers });
  act(() => hook.result.current.turnstileSlots[0]?.onReady({ execute: vi.fn(), reset: vi.fn() }));
  act(() => hook.result.current.onFiles(files));
  return hook;
}

describe("useUpload while sending", () => {
  it("reports one percentage from the bytes sent, and 100 only after every photograph is saved", async () => {
    const { result } = await ready([photo("a.jpg", 1000), photo("b.jpg", 1000)]);
    env.hold();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.onSubmit(submitEvent(form()));
    });
    await vi.waitFor(() => expect(env.sent).toHaveLength(2));
    expect(result.current.busy).toBe(true);
    expect(result.current.progress?.percent).toBe(0);
    act(() => env.progress("a.jpg", 500));
    expect(result.current.progress?.percent).toBe(25);
    act(() => env.progress("a.jpg", 1000));
    act(() => env.progress("b.jpg", 1000));
    expect(result.current.progress?.percent).toBe(99);
    expect(result.current.progress?.text).toBe(copy.upload.progress(0, 2));
    await act(async () => {
      env.release();
      await pending;
    });
    expect(result.current.finished).not.toBeNull();
  });

  it("ignores new files, and a removal of a photograph whose send has begun, while a send is in progress", async () => {
    const { result } = await ready([photo("a.jpg")]);
    env.hold();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.onSubmit(submitEvent(form()));
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.submitLabel).toBe(copy.upload.busy);
    act(() => result.current.onFiles([photo("late.jpg")]));
    await vi.waitFor(() => expect(env.sent).toHaveLength(1));
    expect(result.current.previews[0]!.canRemove).toBe(false);
    act(() => result.current.onRemove(result.current.previews[0]!.id));
    expect(result.current.previews.map((item) => item.name)).toEqual(["a.jpg"]);
    await act(async () => {
      env.release();
      await pending;
    });
    expect(result.current.busy).toBe(false);
    expect(env.sent.map((item) => item.name)).toEqual(["a.jpg"]);
  });

  it("removes only the photograph being prepared, frees only its preview, and sends the rest", async () => {
    let finishResize: (made: ReturnType<typeof copiesOf>) => void = () => undefined;
    vi.mocked(resizePhoto).mockImplementation((file) =>
      (file as File).name === "scan.heic" ? new Promise((resolve) => (finishResize = resolve)) : Promise.resolve(copiesOf(file)),
    );
    const { result } = await ready([photo("scan.heic"), photo("b.jpg"), photo("c.jpg")]);
    const scanId = result.current.previews[0]!.id;
    env.hold();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.onSubmit(submitEvent(form()));
    });
    await vi.waitFor(() => expect(env.sent.map((item) => item.name)).toEqual(["b.jpg"]));
    const preparing = result.current.previews.find((item) => item.id === scanId)!;
    expect(preparing.canRemove).toBe(true);
    expect(result.current.previews.find((item) => item.name === "b.jpg")!.canRemove).toBe(false);

    act(() => result.current.onRemove(scanId));
    expect(result.current.previews.map((item) => item.name)).toEqual(["b.jpg", "c.jpg"]);
    expect(env.revoked).toEqual(["blob:photo-1"]);

    finishResize(copiesOf(photo("scan.jpg")));
    // The removed photograph's turn passes to the next one, which is then sent.
    await vi.waitFor(() => expect(env.sent.map((item) => item.name).sort()).toEqual(["b.jpg", "c.jpg"]));
    await act(async () => {
      env.release();
      await pending;
    });
    expect(env.sent.map((item) => item.name).sort()).toEqual(["b.jpg", "c.jpg"]);
    expect(result.current.finished).toEqual({ sentences: [copy.upload.addedManyArchive(2)], path: "/archive", linkLabel: copy.upload.viewArchive, canShare: true });
    expect(toastError).not.toHaveBeenCalled();
  });

  it("does not send, or fail, when the only photograph is removed while it is being prepared", async () => {
    let failResize: (error: Error) => void = () => undefined;
    vi.mocked(resizePhoto).mockImplementation(() => new Promise((_resolve, reject) => (failResize = reject)));
    const { result } = await ready([photo("scan.heic")]);
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.onSubmit(submitEvent(form()));
    });
    await vi.waitFor(() => expect(resizePhoto).toHaveBeenCalled());
    act(() => result.current.onRemove(result.current.previews[0]!.id));
    failResize(new Error("decode"));
    await act(async () => {
      await pending;
    });
    expect(env.sent).toEqual([]);
    expect(result.current.previews).toEqual([]);
    expect(result.current.finished).toBeNull();
    expect(toastError).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });
});

describe("useUpload with dropped files", () => {
  it("adds dropped photographs the way chosen ones are added", async () => {
    const { result } = await ready([]);
    act(() => result.current.onFiles([photo("a.jpg")]));
    expect(result.current.previews.map((item) => item.name)).toEqual(["a.jpg"]);
  });

  it("holds dropped files to the same kinds as the picker, and says how many were left out", async () => {
    const { result } = await ready([]);
    const notes = new File(["x"], "notes.pdf", { type: "application/pdf" });
    const clip = new File(["x"], "clip.mp4", { type: "video/mp4" });
    act(() => result.current.onFiles([photo("a.jpg"), notes, clip]));
    expect(result.current.previews.map((item) => item.name)).toEqual(["a.jpg"]);
    expect(toastError).toHaveBeenCalledWith(copy.upload.skipped(2));
  });

  it("makes no preview address for a file it leaves out", async () => {
    const { result } = await ready([]);
    act(() => result.current.onFiles([new File(["x"], "notes.pdf", { type: "application/pdf" })]));
    expect(result.current.previews).toEqual([]);
    expect(env.revoked).toEqual([]);
  });

  it("resizes a dropped photograph on the device, the same as a chosen one, and sends it with a bot check", async () => {
    const { result } = await ready([]);
    act(() => result.current.onFiles([photo("dropped.heic")]));
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(resizePhoto).toHaveBeenCalledTimes(1);
    expect(env.sent.map((item) => item.name)).toEqual(["dropped.heic"]);
    expect(env.sent[0]?.token).toBe("bot-check-token");
  });

  it("takes as many photographs as one post holds, and says so when there were more", async () => {
    const many = Array.from({ length: MAX_PHOTOS_PER_POST + 2 }, (_, n) => photo(`${n}.jpg`));
    const { result } = await ready(many.slice(0, 5));
    expect(toastError).not.toHaveBeenCalled();
    act(() => result.current.onFiles(many.slice(5)));
    expect(result.current.previews).toHaveLength(MAX_PHOTOS_PER_POST);
    expect(toastError.mock.calls).toEqual([[copy.upload.tooMany(MAX_PHOTOS_PER_POST)]]);
    act(() => result.current.onFiles([photo("one-more.jpg")]));
    expect(result.current.previews).toHaveLength(MAX_PHOTOS_PER_POST);
  });
});
