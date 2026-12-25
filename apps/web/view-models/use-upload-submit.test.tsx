import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { withProviders } from "@/screen-test/fake-supabase";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent } from "./upload-hook-fixtures";
import { useUploadSubmit } from "./use-upload-submit";
import { useUploadTransfer } from "./use-upload-transfer";

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const router = { push: vi.fn(), refresh: vi.fn() };
const toastError = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({
  toast: Object.assign((message: string) => message, { error: (message: string) => toastError(message) }),
}));
vi.mock("@/components/providers", () => ({
  useSupabase: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }),
}));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
vi.mock("./upload-token", () => ({
  createTokenPool: () => ({ nextToken: async () => "bot-check-token", begin: vi.fn(), end: vi.fn(), onReady: vi.fn(), onToken: vi.fn() }),
  tokenSlots: () => [{ onToken: vi.fn(), onReady: vi.fn() }],
}));

let env: ReturnType<typeof stubUploadEnvironment>;
let failNames: string[];

beforeEach(() => {
  photos = fakeDevicePhotos();
  failNames = [];
  env = stubUploadEnvironment(() => failNames);
  vi.mocked(resizePhoto).mockImplementation(async (file) => copiesOf(file));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function item(name: string, index: number) {
  return { id: `${index}:${name}`, file: photo(name), previewUrl: `blob:${name}` };
}

// The queue the hook works on, as plain data and spies. The real queue is covered in use-upload-queue.test.tsx.
function submit(names: string[], siteKey = "site-key") {
  const items = names.map(item);
  const queue = { items, rows: [], setRows: vi.fn(), release: vi.fn(), restore: vi.fn() };
  const busyRef = { current: false };
  const { Providers, queries } = withProviders(null);
  const hook = renderHook(
    () => {
      const transfer = useUploadTransfer();
      return { transfer, ...useUploadSubmit({ siteKey, queue, busyRef, transfer, host: {} }) };
    },
    { wrapper: Providers },
  );
  act(() => hook.result.current.turnstileSlots[0]?.onReady({ execute: vi.fn(), reset: vi.fn() }));
  return { ...hook, queue, items, busyRef, queries };
}

describe("useUploadSubmit", () => {
  it("is ready only when the bot check is ready and something is left to send", () => {
    const empty = submit([]);
    expect(empty.result.current.submitEnabled).toBe(false);
    const ready = submit(["a.jpg"]);
    expect(ready.result.current.submitEnabled).toBe(true);
  });

  it("says the bot check is missing, and sends nothing, without a site key", async () => {
    const { result } = submit(["a.jpg"], "");
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(toastError).toHaveBeenCalledWith(copy.turnstile.missing);
    expect(env.sent).toEqual([]);
  });

  it("sends each photograph with the shared details, a key and a token, and leaves the busy flag clear after", async () => {
    const { result, busyRef } = submit(["a.jpg", "b.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form("1999"))));
    expect(env.sent.map((sent) => sent.name).sort()).toEqual(["a.jpg", "b.jpg"]);
    expect(env.sent.every((sent) => sent.batchYear === "1999" && sent.token === "bot-check-token")).toBe(true);
    expect(env.sent.every((sent) => sent.authorization === null)).toBe(true);
    expect(busyRef.current).toBe(false);
    expect(result.current.busy).toBe(false);
  });

  it("finishes after a clean send: shows the finished state, releases the queue's photographs, and stays on the page", async () => {
    const { result, queue, items } = submit(["a.jpg", "b.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedManyArchive(2)]);
    expect(queue.release).toHaveBeenCalledWith(items);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
    expect(result.current.savedCount()).toBe(0);
  });

  it("clears the finished state, and everything counted for the batch, when asked", async () => {
    const { result } = submit(["a.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.finished).not.toBeNull();
    act(() => result.current.clearFinished());
    expect(result.current.finished).toBeNull();
  });

  it("clears the bytes counted for the batch, and every lock, when the batch is finished", async () => {
    const { result } = submit(["a.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.transfer.state).toEqual({ sizes: {}, sent: {}, locked: [], waiting: [] });
    expect(result.current.transfer.state.sizes).toEqual({});
    expect(result.current.transfer.state.locked).toEqual([]);
  });

  it("keeps what the server accepted when another photograph fails, and does not finish", async () => {
    failNames = ["b.jpg"];
    const { result, queue } = submit(["a.jpg", "b.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(result.current.savedCount()).toBe(1);
    expect(queue.release).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith(copy.upload.notAdded(1) + " " + copy.upload.keptAdded(1) + " " + copy.upload.retryHint);
  });

  it("finish clears what was accepted, so the next batch starts clean", async () => {
    failNames = ["b.jpg"];
    const { result, items } = submit(["a.jpg", "b.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    act(() => result.current.finish(items));
    expect(result.current.savedCount()).toBe(0);
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedArchive]);
  });

  it("makes one post of an upload, keeps it for the retry, and starts another for the next upload", async () => {
    failNames = ["b.jpg"];
    const { result } = submit(["a.jpg", "b.jpg", "c.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    failNames = [];
    await act(() => result.current.onSubmit(submitEvent(form())));
    const placed = env.sent.map(({ name, position }) => `${name} ${position}`);
    expect([...new Set(placed)].sort()).toEqual(["a.jpg 0", "b.jpg 1", "c.jpg 2"]);
    expect(new Set(env.sent.map(({ post }) => post)).size).toBe(1);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(new Set(env.sent.map(({ post }) => post)).size).toBe(2);
  });

  it("forget drops a photograph's upload key, so only a photograph that is sent again keeps its key", async () => {
    failNames = ["b.jpg"];
    const { result } = submit(["a.jpg", "b.jpg"]);
    await act(() => result.current.onSubmit(submitEvent(form())));
    const key = env.sent.find((sent) => sent.name === "b.jpg")!.key;
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.sent.filter((sent) => sent.name === "b.jpg").map((sent) => sent.key)).toEqual([key, key]);
    act(() => result.current.forget("1:b.jpg"));
    await act(() => result.current.onSubmit(submitEvent(form())));
    const keys = env.sent.filter((sent) => sent.name === "b.jpg").map((sent) => sent.key);
    expect(keys[2]).not.toBe(key);
  });

  it("makes every kept photograph list a stale one as soon as one photograph is saved, even when another fails", async () => {
    failNames = ["b.jpg"];
    const { result, queries } = submit(["a.jpg", "b.jpg"]);
    queries.setQueryData(["photos", "feed"], []);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(queries.getQueryState(["photos", "feed"])?.isInvalidated).toBe(true);
  });

  it("leaves the kept lists alone when nothing was saved", async () => {
    failNames = ["a.jpg"];
    const { result, queries } = submit(["a.jpg"]);
    queries.setQueryData(["photos", "feed"], []);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(queries.getQueryState(["photos", "feed"])?.isInvalidated).toBe(false);
  });

  it("wipes the photographs kept on the device when the server says the session has ended, and for no other refusal", async () => {
    failNames = ["a.jpg", "signed-out.jpg"];
    const [refused, signedOut] = [submit(["a.jpg"]), submit(["signed-out.jpg"])];
    await act(() => refused.result.current.onSubmit(submitEvent(form())));
    expect(photos.clear).not.toHaveBeenCalled();
    await act(() => signedOut.result.current.onSubmit(submitEvent(form())));
    expect(photos.clear).toHaveBeenCalledTimes(1);
  });
});
