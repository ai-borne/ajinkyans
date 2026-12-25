import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import { SEND_STALLS_AFTER_MS } from "@/lib/send-with-progress";
import { UploadFailure } from "@/lib/upload-failure";
import { RETRY_AFTER_MS } from "@/lib/upload-recovery";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { fakeClock, fakeLine } from "@/screen-test/fake-line";
import { withProviders } from "@/screen-test/fake-supabase";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent, type Fate } from "./upload-hook-fixtures";
import { useUpload } from "./use-upload";

// A real send from the button to the server on a bad line. The hook, the bot check pool and the sender are the real ones; the phone's
// line and clock, the server and Cloudflare's widget are made up.
let line = fakeLine();
let clock = fakeClock();
vi.mock("@/lib/connection", async (original) => ({ ...(await original<object>()), deviceConnection: () => line.connection }));
vi.mock("@/lib/timers", () => ({ deviceTimers: () => clock.timers }));

const toastError = vi.fn();
const getSession = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: (message: string) => toastError(message) } }));
vi.mock("@/components/providers", () => ({ useSupabase: () => ({ auth: { getSession } }) }));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
vi.mock("@/lib/capture-day", () => ({ captureDayOf: async () => null, fetchDateReader: vi.fn() }));

let env: ReturnType<typeof stubUploadEnvironment>;
let checks: number;
let sessions: number;

beforeEach(() => {
  line = fakeLine();
  clock = fakeClock();
  checks = 0;
  sessions = 0;
  getSession.mockImplementation(async () => ({ data: { session: { access_token: `token-${(sessions += 1)}` } } }));
  vi.mocked(resizePhoto).mockImplementation(async (file) => copiesOf(file));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

/** The form with these photographs chosen and the button pressed. Each one's fates are what becomes of its sends, in turn. */
async function press(names: string[], fates: Record<string, Fate[]> = {}, { held = false } = {}) {
  env = stubUploadEnvironment(() => [], fates);
  if (held) env.hold();
  const hook = renderHook(() => useUpload("site-key"), { wrapper: withProviders(null).Providers });
  act(() => {
    for (const slot of hook.result.current.turnstileSlots) {
      slot.onReady({ execute: () => queueMicrotask(() => slot.onToken(`check-${(checks += 1)}`)), reset: vi.fn() });
    }
  });
  act(() => hook.result.current.onFiles(names.map((name) => photo(name))));
  await act(async () => void hook.result.current.onSubmit(submitEvent(form())));
  await pass(0);
  return hook;
}
const pass = (ms: number) => act(() => clock.pass(ms));
const sentOf = (name: string) => env.sent.filter((sent) => sent.name === name);
const allTries = RETRY_AFTER_MS.reduce((sum, ms) => sum + ms, 0);

describe("a photograph that does not get through", () => {
  it("is sent again by itself after 2, 5, 15 and 60 seconds, and only then with a button", async () => {
    const { result } = await press(["a.jpg"], { "a.jpg": Array<Fate>(5).fill("dropped") });
    for (const [tries, ms] of RETRY_AFTER_MS.entries()) {
      expect(env.sent).toHaveLength(tries + 1);
      expect(result.current.previews[0]!.note).toBe(copy.upload.tryingAgain);
      await pass(ms - 1);
      expect(env.sent).toHaveLength(tries + 1);
      expect(result.current.busy).toBe(true);
      await pass(1);
    }
    expect(env.sent).toHaveLength(5);
    expect(result.current.busy).toBe(false);
    expect(result.current.submitLabel).toBe(copy.upload.retry(1));
    expect(result.current.submitEnabled).toBe(true);
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.saved()).toEqual(["a.jpg"]);
    expect(result.current.finished).not.toBeNull();
  });

  it("is added once when only the answer was lost", async () => {
    const { result } = await press(["a.jpg"], { "a.jpg": ["droppedAfter"] });
    expect(env.saved()).toEqual(["a.jpg"]);
    await pass(RETRY_AFTER_MS[0]);
    expect(env.sent).toHaveLength(2);
    expect(env.saved()).toEqual(["a.jpg"]);
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedArchive]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("has a new bot check and the session of the moment each time, and the same key, post and place", async () => {
    await press(["a.jpg", "b.jpg"], { "b.jpg": ["dropped", "checkAgain", "dropped"] });
    await pass(allTries);
    const tries = sentOf("b.jpg");
    expect(tries).toHaveLength(4);
    expect(new Set(env.sent.map(({ token }) => token)).size).toBe(env.sent.length);
    expect(new Set(tries.map(({ authorization }) => authorization)).size).toBe(4);
    expect(new Set(tries.map(({ key }) => key)).size).toBe(1);
    expect(new Set(env.sent.map(({ post }) => post)).size).toBe(1);
    expect(new Set(tries.map(({ position }) => position))).toEqual(new Set(["1"]));
    expect(env.saved().sort()).toEqual(["a.jpg", "b.jpg"]);
  });

  it("starts afresh when nothing has moved for a minute", async () => {
    const { result } = await press(["a.jpg"], { "a.jpg": ["silent"] });
    expect(result.current.previews[0]!.note).toBe(copy.upload.checking);
    await pass(SEND_STALLS_AFTER_MS);
    expect(result.current.previews[0]!.note).toBe(copy.upload.tryingAgain);
    await pass(RETRY_AFTER_MS[0]);
    expect(env.sent).toHaveLength(2);
    expect(env.saved()).toEqual(["a.jpg"]);
    expect(result.current.finished).not.toBeNull();
  });
});

describe("a phone that goes offline", () => {
  it("pauses, says so, and sends the rest by itself when it is back, each photograph once", async () => {
    const { result } = await press(["a.jpg", "b.jpg", "c.jpg", "d.jpg"], {}, { held: true });
    expect(env.sent.map(({ name }) => name)).toEqual(["a.jpg", "b.jpg"]);
    act(() => line.goOffline());
    await pass(10 * allTries);
    expect(env.sent).toHaveLength(2);
    expect(result.current.busy).toBe(true);
    expect(result.current.submitLabel).toBe(copy.upload.waitingForLine);
    expect(result.current.previews[0]!.note).toBe(copy.upload.waitingForLine);
    expect(result.current.progress?.note).toBe(copy.status.offlineUnsent(4));
    expect(toastError).not.toHaveBeenCalled();
    env.release();
    act(() => line.comeBack());
    await pass(0);
    expect(env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedManyArchive(4)]);
    expect(result.current.busy).toBe(false);
  });

  it("makes the photographs ready meanwhile, so they are kept on the device, and sends them when it is back", async () => {
    line.goOffline();
    await press(["a.jpg"]);
    expect(resizePhoto).toHaveBeenCalledOnce();
    expect(env.sent).toHaveLength(0);
    act(() => line.comeBack());
    await pass(0);
    expect(env.saved()).toEqual(["a.jpg"]);
  });
});

describe("a slow line", () => {
  it("takes one photograph at a time", async () => {
    line.slowDown();
    await press(["a.jpg", "b.jpg"], {}, { held: true });
    expect(env.sent).toHaveLength(1);
    env.release();
    await pass(0);
    expect(env.saved()).toEqual(["a.jpg", "b.jpg"]);
  });
});

describe("a photograph that can never be added", () => {
  const cannotOpen = () =>
    vi.mocked(resizePhoto).mockImplementation(async (file) => {
      if ((file as File).name.endsWith(".heic")) throw new UploadFailure("cannotWork", copy.upload.heic);
      return copiesOf(file);
    });

  it("gets its explanation and never a Retry, and the others are added", async () => {
    cannotOpen();
    const { result } = await press(["a.jpg", "b.heic"]);
    expect(result.current.finished?.sentences).toEqual([copy.upload.addedArchive, copy.upload.leftOut(1)]);
    expect(result.current.previews.map(({ name, status, error }) => [name, status, error])).toEqual([["b.heic", "error", copy.upload.heic]]);
    expect(result.current.submitLabel).toBe(copy.upload.submit(0));
    expect(result.current.submitEnabled).toBe(false);
    expect(result.current.progress).toBeNull();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("is said once when it was the only one, with nothing to press", async () => {
    cannotOpen();
    const { result } = await press(["b.heic"]);
    expect(result.current.finished).toBeNull();
    expect(result.current.submitEnabled).toBe(false);
    expect(toastError.mock.calls).toEqual([[copy.upload.notAdded(1)]]);
    // So the band leads to its explanation. It is not one that sign-out would lose.
    expect(uploadStatus.now()).toEqual({ ...NOTHING_SENDING, refused: 1 });
    act(() => result.current.onRemove(result.current.previews[0]!.id));
    expect(result.current.previews).toEqual([]);
    expect(uploadStatus.now()).toEqual(NOTHING_SENDING);
    expect(result.current.finished).toBeNull();
  });

  it("does not stand in the way of the next upload, nor count in it", async () => {
    cannotOpen();
    const { result } = await press(["b.heic"]);
    act(() => result.current.onFiles([photo("c.jpg")]));
    expect(result.current.submitLabel).toBe(copy.upload.submit(1));
    await act(() => result.current.onSubmit(submitEvent(form())));
    expect(env.saved()).toEqual(["c.jpg"]);
    expect(result.current.previews.map(({ name }) => name)).toEqual(["b.heic"]);
  });
});

describe("a refusal that sending again would not change", () => {
  it("stops the rest at once, with a button, when the limit is reached", async () => {
    const { result } = await press(["a.jpg", "b.jpg", "c.jpg", "d.jpg"], { "a.jpg": ["limited"], "b.jpg": ["limited"] });
    expect([...sentOf("c.jpg"), ...sentOf("d.jpg")]).toEqual([]);
    expect(clock.left()).toEqual([]);
    expect(result.current.busy).toBe(false);
    expect(result.current.submitLabel).toBe(copy.upload.retry(4));
    expect(result.current.signInHref).toBeNull();
  });

  it("leads to the sign-in page when the session has ended", async () => {
    const { result } = await press(["a.jpg"], { "a.jpg": ["signedOut"] });
    expect(env.sent).toHaveLength(1);
    expect(result.current.previews[0]!.error).toBe(copy.upload.signedOut);
    expect(result.current.signInHref).toBe("/login");
  });
});

describe("what the rest of the app is told", () => {
  it("is how many photographs are still to be added, and whether one waits", async () => {
    expect(uploadStatus.now()).toEqual(NOTHING_SENDING);
    await press(["a.jpg", "b.jpg"], { "b.jpg": ["dropped"] });
    expect(uploadStatus.now()).toEqual({ unsent: 1, waiting: true, total: 2, stopped: 0, refused: 0, kept: false });
    await pass(RETRY_AFTER_MS[0]);
    expect(uploadStatus.now()).toEqual(NOTHING_SENDING);
  });

  it("is nothing once the member pages are left, which also ends every wait. What is kept on the device goes on at the next opening", async () => {
    const { unmount } = await press(["a.jpg", "b.jpg"], { "a.jpg": ["dropped"], "b.jpg": ["dropped"] });
    unmount();
    expect(uploadStatus.now()).toEqual(NOTHING_SENDING);
    await pass(allTries);
    expect(env.sent).toHaveLength(2);
    expect(line.watching()).toBe(0);
    expect(clock.left()).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("is how many need the member, once every try has failed", async () => {
    await press(["a.jpg", "b.jpg"], { "a.jpg": Array<Fate>(5).fill("dropped") });
    await pass(allTries);
    expect(uploadStatus.now()).toEqual({ unsent: 0, waiting: false, total: 0, stopped: 1, refused: 0, kept: false });
  });
});
