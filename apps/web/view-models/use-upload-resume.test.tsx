import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import { RETRY_AFTER_MS } from "@/lib/upload-recovery";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import type { UploadStore } from "@/lib/upload-store";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeClock, fakeLine } from "@/screen-test/fake-line";
import { withProviders } from "@/screen-test/fake-supabase";
import { fakeUnsentDevice } from "@/screen-test/fake-unsent-device";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent, type Fate } from "./upload-hook-fixtures";
import { useUpload } from "./use-upload";

// The app closed and opened again in the middle of an upload: a phone that keeps what is written down, and one page of the app after
// another on it. The hook, the store and the sender are the real ones.
const A = "11111111-1111-4111-8111-111111111111";
const B = "33333333-3333-4333-8333-333333333333";

let line = fakeLine();
let clock = fakeClock();
let device = fakeUnsentDevice();
let store: UploadStore;
let signedIn = A;
vi.mock("@/lib/connection", async (original) => ({ ...(await original<object>()), deviceConnection: () => line.connection }));
vi.mock("@/lib/timers", () => ({ deviceTimers: () => clock.timers }));
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => fakeDevicePhotos() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (message: string) => toastError(message) } }));
vi.mock("@/components/providers", () => ({
  useSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: `token of ${signedIn}`, user: { id: signedIn } } } }) } }),
}));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
vi.mock("@/lib/capture-day", () => ({ captureDayOf: async () => "1998-06-21", fetchDateReader: vi.fn() }));

let env: ReturnType<typeof stubUploadEnvironment>;
let fates: Record<string, Fate[]>;
let checks = 0;
beforeEach(() => {
  [line, clock, device, signedIn, fates, checks] = [fakeLine(), fakeClock(), fakeUnsentDevice(), A, {}, 0];
  env = stubUploadEnvironment(() => [], fates);
  vi.mocked(resizePhoto).mockImplementation(async (file) => copiesOf(file));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const pass = (ms: number) => act(() => clock.pass(ms));
const settle = async () => {
  for (let turn = 0; turn < 8; turn += 1) await pass(0);
};

/** The app is opened by this member. `botCheck` is whether Cloudflare's widget arrives. */
async function openApp(memberId: string, { botCheck = true } = {}) {
  store = device.open();
  signedIn = memberId;
  const onFinished = vi.fn();
  const hook = renderHook(() => useUpload("site-key", { memberId, onFinished }), { wrapper: withProviders(null).Providers });
  await settle();
  const cloudflareArrives = async () => {
    act(() => {
      for (const slot of hook.result.current.turnstileSlots) {
        slot.onReady({ execute: () => queueMicrotask(() => slot.onToken(`check-${(checks += 1)}`)), reset: vi.fn() });
      }
    });
    await settle();
  };
  if (botCheck) await cloudflareArrives();
  const own = store;
  /** The app is closed. What a swiped-away app leaves, which cannot tidy up, is tried in a real browser (e2e/member-resume.spec.ts). */
  const closeApp = () => {
    hook.unmount();
    device.close(own);
  };
  return { ...hook, closeApp, cloudflareArrives, onFinished };
}
type App = Awaited<ReturnType<typeof openApp>>;
async function add(app: App, names: string[]) {
  act(() => app.result.current.onFiles(names.map((name) => photo(name))));
  await act(async () => void app.result.current.onSubmit(submitEvent(form("1998"))));
  await settle();
}
const sentOf = (name: string) => env.sent.filter((sent) => sent.name === name);

describe("an upload that the app was closed in the middle of", () => {
  it("is finished at the next opening, with nothing pressed: each photograph once, in the post it was in", async () => {
    fates["a.jpg"] = ["added"];
    fates["b.jpg"] = ["dropped"];
    fates["c.jpg"] = ["dropped"];
    const before = await openApp(A);
    await add(before, ["a.jpg", "b.jpg", "c.jpg"]);
    expect(env.saved()).toEqual(["a.jpg"]);
    before.closeApp();

    const after = await openApp(A);
    expect(env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(sentOf("a.jpg")).toHaveLength(1);
    for (const name of ["b.jpg", "c.jpg"]) {
      const [first, last] = [sentOf(name)[0]!, sentOf(name).at(-1)!];
      expect([last.key, last.post, last.position, last.batchYear]).toEqual([first.key, first.post, first.position, "1998"]);
      expect(last.token).not.toBe(first.token);
    }
    expect(after.onFinished).toHaveBeenCalledTimes(1);
    expect(uploadStatus.now()).toEqual(NOTHING_SENDING);
    after.closeApp();

    const sends = env.sent.length;
    await openApp(A);
    expect(env.sent).toHaveLength(sends);
    expect(await store.count()).toBe(0);
  });

  it("adds one only once when it was saved and just the answer was lost", async () => {
    fates["a.jpg"] = ["droppedAfter"];
    const before = await openApp(A);
    await add(before, ["a.jpg"]);
    before.closeApp();
    await openApp(A);
    expect(sentOf("a.jpg")).toHaveLength(2);
    expect(env.saved()).toEqual(["a.jpg"]);
  });

  it("is carried on by one page only, though the app is open in two", async () => {
    env.hold();
    const first = await openApp(A);
    await add(first, ["a.jpg"]);
    const second = await openApp(A);
    expect(second.result.current.previews).toEqual([]);
    expect(sentOf("a.jpg")).toHaveLength(1);
  });

  it("is seen and sent by nobody but the member who began it", async () => {
    fates["a.jpg"] = ["dropped"];
    const before = await openApp(A);
    await add(before, ["a.jpg"]);
    before.closeApp();
    const theirs = await openApp(B);
    expect(theirs.result.current.previews).toEqual([]);
    expect(theirs.result.current.botCheck).toBe(false);
    expect(await store.count()).toBe(0);
    theirs.closeApp();
    await openApp(A);
    expect(sentOf("a.jpg")).toHaveLength(1);
  });

  it("stops when another member has signed in on the device meanwhile, and nothing is sent in their name", async () => {
    fates["a.jpg"] = ["dropped"];
    const app = await openApp(A);
    await add(app, ["a.jpg"]);
    signedIn = B;
    await pass(RETRY_AFTER_MS[0]);
    expect(sentOf("a.jpg")).toHaveLength(1);
    expect(app.result.current.signInHref).toBe("/login");
  });

  it("shows what it sends, by its small copy, and says that photographs wait until Cloudflare's check is here", async () => {
    fates["a.jpg"] = ["dropped"];
    const before = await openApp(A);
    await add(before, ["a.jpg"]);
    before.closeApp();
    const after = await openApp(A, { botCheck: false });
    expect(after.result.current.previews.map(({ name }) => name)).toEqual(["a.jpg"]);
    expect(after.result.current.busy).toBe(true);
    expect(uploadStatus.now()).toEqual({ unsent: 1, waiting: true, total: 1, stopped: 0, refused: 0, kept: true });
    expect(sentOf("a.jpg")).toHaveLength(1);
    await after.cloudflareArrives();
    expect(env.saved()).toEqual(["a.jpg"]);
  });

  it("does not begin at all when the member ends it first, as while their account is being deleted, and is kept", async () => {
    fates["a.jpg"] = ["dropped"];
    const before = await openApp(A);
    await add(before, ["a.jpg"]);
    before.closeApp();
    const sends = env.sent.length;
    const after = await openApp(A, { botCheck: false });
    act(() => after.result.current.stop());
    await after.cloudflareArrives();
    expect(env.sent).toHaveLength(sends);
    expect(await store.count()).toBe(1);
    expect(uploadStatus.now()).toMatchObject({ unsent: 0, stopped: 1 });
    await act(async () => void after.result.current.onSubmit(submitEvent(form("1998"))));
    await settle();
    expect(env.saved()).toEqual(["a.jpg"]);
  });

  it("can have a photograph taken out before it goes on, which is then never sent and leaves the device", async () => {
    fates["a.jpg"] = ["dropped"];
    const before = await openApp(A);
    await add(before, ["a.jpg"]);
    before.closeApp();
    const after = await openApp(A, { botCheck: false });
    act(() => after.result.current.onRemove(after.result.current.previews[0]!.id));
    await after.cloudflareArrives();
    expect(sentOf("a.jpg")).toHaveLength(1);
    expect(after.result.current.busy).toBe(false);
    expect(await store.count()).toBe(0);
  });
});

describe("what is kept on the device of an upload", () => {
  it("is every photograph, before the first is even sent, so the app can be closed at once", async () => {
    env.hold();
    const app = await openApp(A);
    await add(app, ["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
    expect(env.sent).toHaveLength(2);
    expect(await store.count()).toBe(4);
    expect(uploadStatus.now()).toMatchObject({ unsent: 4, total: 4, kept: true });
    expect(app.result.current.progress!.hint).toBe(copy.upload.mayLeave);
  });

  it("is also there when the line went before anything was sent", async () => {
    const app = await openApp(A);
    act(() => line.goOffline());
    await add(app, ["a.jpg", "b.jpg"]);
    expect(env.sent).toHaveLength(0);
    expect(await store.count()).toBe(2);
  });

  it("goes with each photograph that is sent, and with one that can never be added", async () => {
    fates["b.jpg"] = ["refused"];
    await add(await openApp(A), ["a.jpg", "b.jpg"]);
    expect(await store.count()).toBe(0);
  });

  it("stays when every try has failed, for the button and for the next opening", async () => {
    fates["a.jpg"] = Array<Fate>(5).fill("dropped");
    const app = await openApp(A);
    await add(app, ["a.jpg"]);
    await pass(RETRY_AFTER_MS.reduce((sum, ms) => sum + ms, 0));
    expect(app.result.current.submitLabel).toBe(copy.upload.retry(1));
    expect(uploadStatus.now()).toMatchObject({ unsent: 0, stopped: 1 });
    expect(await store.count()).toBe(1);
  });

  it("goes when the session has ended", async () => {
    fates["a.jpg"] = ["signedOut"];
    await add(await openApp(A), ["a.jpg", "b.jpg", "c.jpg"]);
    await settle();
    expect(await store.count()).toBe(0);
  });

  it("is left alone when a send is stopped, which cuts off whatever is on its way and says nothing", async () => {
    env.hold();
    const app = await openApp(A);
    await add(app, ["a.jpg", "b.jpg", "c.jpg"]);
    await act(async () => app.result.current.stop());
    await settle();
    env.release();
    expect(env.sent).toHaveLength(2);
    expect(env.saved()).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
    expect(await store.count()).toBe(3);
  });
});

describe("Cloudflare's bot check", () => {
  it("is asked for only when there is something to send, and then stays", async () => {
    const app = await openApp(A);
    expect(app.result.current.botCheck).toBe(false);
    act(() => app.result.current.onFiles([photo("a.jpg")]));
    expect(app.result.current.botCheck).toBe(true);
    act(() => app.result.current.onRemove(app.result.current.previews[0]!.id));
    expect(app.result.current.botCheck).toBe(true);
  });
});

describe("the sheet, closed and opened again", () => {
  it("drops photographs that were only chosen, and keeps those that wait for the member, with their words", async () => {
    const app = await openApp(A);
    act(() => app.result.current.onFiles([photo("a.jpg")]));
    act(() => app.result.current.onClosed());
    expect(app.result.current.previews).toEqual([]);
    expect(app.result.current.words).toBeNull();

    fates["b.jpg"] = ["limited"];
    await add(app, ["b.jpg"]);
    act(() => app.result.current.onFiles([photo("c.jpg")]));
    act(() => app.result.current.onClosed());
    expect(app.result.current.previews.map(({ name }) => name)).toEqual(["b.jpg"]);
    expect(app.result.current.words).toMatchObject({ batchYear: "1998", occasion: "sports" });
  });

  it("leaves a send that is going on alone", async () => {
    env.hold();
    const app = await openApp(A);
    await add(app, ["a.jpg", "b.jpg", "c.jpg"]);
    act(() => app.result.current.onClosed());
    env.release();
    await settle();
    expect(env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(app.result.current.finished?.sentences).toEqual([copy.upload.addedManyArchive(3)]);
    act(() => app.result.current.onClosed());
    expect(app.result.current.finished).toBeNull();
  });
});
