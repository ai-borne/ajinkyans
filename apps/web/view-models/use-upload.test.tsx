import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import { useUpload } from "./use-upload";
import { withProviders } from "@/screen-test/fake-supabase";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent } from "./upload-hook-fixtures";

// What the page does around the hook: sign-in, navigation, messages, the bot check and the picture resizer.
// Everything else (selection, queue, retry, outcome, progress) is the real code, so this pins how useUpload
// behaves as seen from the form.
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

// The only files that are given the upload.
const READERS = ["components/upload-form.tsx", "components/upload-host.tsx", "view-models/use-upload-host.ts"];

describe("useUpload", () => {
  it("hands out nothing that no screen reads, so what is left over from an older screen cannot stay", async () => {
    const { result } = await ready([]);
    const readers = READERS.map((file) => readFileSync(join(process.cwd(), file), "utf8")).join("\n");
    const isRead = (name: string) => new RegExp(`\\bupload\\.${name}\\b|\\{[^}]*\\b${name}\\b[^}]*\\} = upload\\b`).test(readers);
    expect(Object.keys(result.current).filter((name) => !isRead(name))).toEqual([]);
  });

  it("lists each chosen photograph, in order, with a preview address and the submit label", async () => {
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    expect(result.current.previews.map((item) => [item.name, item.previewUrl, item.status])).toEqual([
      ["a.jpg", "blob:photo-1", "idle"],
      ["b.jpg", "blob:photo-2", "idle"],
    ]);
    expect(result.current.submitLabel).toBe(copy.upload.submit(2));
    expect(result.current.submitEnabled).toBe(true);
    expect(result.current.progress).toBeNull();
    expect(result.current.finished).toBeNull();
  });

  it("is not ready to send until the bot check widget is ready and a photograph is chosen", async () => {
    const hook = renderHook(() => useUpload("site-key"), { wrapper: withProviders(null).Providers });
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

  it("sends every photograph with its own key and bot-check token, then shows the finished state and stays on the page", async () => {
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.sent.map((item) => item.name).sort()).toEqual(["a.jpg", "b.jpg"]);
    expect(new Set(env.sent.map((item) => item.key)).size).toBe(2);
    expect(env.sent.every((item) => item.token === "bot-check-token" && item.batchYear === "2001")).toBe(true);
    expect(env.sent.every((item) => item.authorization === "Bearer member-token")).toBe(true);
    expect(result.current.finished).toEqual({ sentences: [copy.upload.addedManyArchive(2)], path: "/archive", linkLabel: copy.upload.viewArchive, canShare: true });
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
    expect(result.current.previews).toEqual([]);
    expect(result.current.progress).toBeNull();
    expect(result.current.busy).toBe(false);
    expect(env.revoked.sort()).toEqual(["blob:photo-1", "blob:photo-2"]);
  });

  it("points a single added photograph at its own page", async () => {
    const { result } = await ready([photo("a.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.finished?.path).toBe("/photo/saved-a.jpg");
    expect(result.current.finished?.linkLabel).toBe(copy.upload.viewPhoto);
  });

  it("offers 'Tell your batch' only for photographs that passed the photo check", async () => {
    const held = await ready([photo("held-a.jpg")]);
    await act(() => held.result.current.onSubmit(submitEvent(form())));
    expect(held.result.current.finished).toEqual({
      sentences: [copy.upload.addedHeld],
      path: "/photo/saved-held-a.jpg",
      linkLabel: copy.upload.viewPhoto,
      canShare: false,
    });
    act(() => held.result.current.onShare());
    expect(opened).not.toHaveBeenCalled();

    const mixed = await ready([photo("a.jpg"), photo("held-b.jpg")]);
    await act(() => mixed.result.current.onSubmit(submitEvent(form("1978"))));
    expect(mixed.result.current.finished?.canShare).toBe(true);
    act(() => mixed.result.current.onShare());
    expect(opened).toHaveBeenCalledTimes(1);
    const [url, target, features] = opened.mock.calls[0] as [string, string, string];
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("/batch/1978");
    expect(target).toBe("_blank");
    expect(features).toBe("noopener,noreferrer");
  });

  it("names an admin as the approver of a held photograph, with no setting to read", async () => {
    const { result } = await ready([photo("held-a.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedHeld]);
    expect(copy.upload.addedHeld).toMatch(/once an admin approves it/);
  });

  it("clears the finished state when the member chooses more photographs", async () => {
    const { result } = await ready([photo("a.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.finished).not.toBeNull();
    act(() => result.current.onFiles([photo("next.jpg")]));
    expect(result.current.finished).toBeNull();
    expect(result.current.previews.map((item) => item.name)).toEqual(["next.jpg"]);
  });

  it("keeps the failed photograph, says so, and on retry sends only it, under the same key", async () => {
    failNames = ["b.jpg"];
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(toastError).toHaveBeenCalledWith(copy.upload.notAdded(1) + " " + copy.upload.keptAdded(1) + " " + copy.upload.retryHint);
    expect(result.current.finished).toBeNull();
    expect(result.current.previews.map((item) => [item.name, item.status])).toEqual([
      ["a.jpg", "done"],
      ["b.jpg", "error"],
    ]);
    expect(result.current.submitLabel).toBe(copy.upload.retry(1));
    expect(result.current.progress).toMatchObject({ failedText: copy.upload.notAdded(1) });
    expect(result.current.progress?.percent).toBeLessThan(100);
    const firstKey = env.sent.find((item) => item.name === "b.jpg")!.key;

    failNames = [];
    env.sent.length = 0;
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.sent.map((item) => [item.name, item.key])).toEqual([["b.jpg", firstKey]]);
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedManyArchive(2)]);
    expect(result.current.previews).toEqual([]);
  });

  it("finishes without sending again when the only photograph left to send is removed", async () => {
    failNames = ["b.jpg"];
    const { result } = await ready([photo("a.jpg"), photo("b.jpg")]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    env.sent.length = 0;
    act(() => result.current.onRemove(result.current.previews.find((item) => item.name === "b.jpg")!.id));
    expect(env.sent).toEqual([]);
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedArchive]);
  });

  it("says the bot check is missing, and sends nothing, when there is no site key", async () => {
    const hook = renderHook(() => useUpload(""), { wrapper: withProviders(null).Providers });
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
});
