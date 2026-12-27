import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { DiagnosticReport } from "@/lib/diagnostics";
import { HeicFailure } from "@/lib/heic-failure";
import { oneAtATime } from "@/lib/one-at-a-time";
import { resizePhoto } from "@/lib/photo-resizer";
import type { UploadStore } from "@/lib/upload-store";
import { withProviders } from "@/screen-test/fake-supabase";
import { fakeUnsentDevice } from "@/screen-test/fake-unsent-device";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent } from "./upload-hook-fixtures";
import { useUpload } from "./use-upload";

// Photographs that the phone cannot draw, through the whole upload and before Post: the hook, the store and the sender are the real ones.
// The rules of making them ready early are in early-copies.test.ts.
const [A, B] = ["11111111-1111-4111-8111-111111111111", "33333333-3333-4333-8333-333333333333"];
let device = fakeUnsentDevice();
let store: UploadStore;
const reported = vi.hoisted(() => [] as DiagnosticReport[]);
vi.mock("@/lib/diagnostics", () => ({ deviceDiagnostics: () => ({ report: (report: DiagnosticReport) => void reported.push(report), crumb: () => undefined }) }));
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/providers", () => ({
  useSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "member-token", user: { id: A } } } }) } }),
}));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
const readDay = vi.hoisted(() => vi.fn());
vi.mock("@/lib/capture-day", () => ({ captureDayOf: readDay, fetchDateReader: vi.fn() }));

let env: ReturnType<typeof stubUploadEnvironment>;
let failNames: string[];
/** The small copies made of each photograph, in turn. */
let thumbs: Record<string, Blob[]>;

beforeEach(() => {
  [failNames, thumbs, reported.length] = [[], {}, 0];
  device = fakeUnsentDevice();
  store = device.open();
  env = stubUploadEnvironment(() => failNames);
  readDay.mockResolvedValue("2019-03-09");
  vi.mocked(resizePhoto).mockImplementation(async (file) => {
    const made = copiesOf(file);
    (thumbs[(file as File).name] ??= []).push(made.copies.thumb);
    return made;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const quiet = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));
/** The photographs written down on the device. Beside them it has only the member's id. */
const written = () => device.written().filter((record) => typeof record !== "string");
async function choose(names: string[]) {
  const hook = renderHook(({ memberId }) => useUpload({ memberId }), { wrapper: withProviders(null).Providers, initialProps: { memberId: A } });
  await quiet();
  act(() => hook.result.current.onFiles(names.map((name) => photo(name))));
  return hook;
}
type Hook = Awaited<ReturnType<typeof choose>>;
const idOf = ({ result }: Hook, name: string) => result.current.previews.find((one) => one.name === name)!.id;
/** What the tiles of these say. */
async function cannotDraw(hook: Hook, names: string[]) {
  act(() => names.forEach((name) => hook.result.current.onCannotDraw(idOf(hook, name))));
  await quiet();
}
const post = ({ result }: Hook) => act(() => result.current.onSubmit(submitEvent(form())));
const shown = ({ result }: Hook) => Object.fromEntries(result.current.previews.map(({ name, copyUrl }) => [name, env.pictureAt(copyUrl)]));
const opened = () => vi.mocked(resizePhoto).mock.calls.map(([file]) => (file as File).name);
/** The next opening ends only when the test says so. */
function slowly() {
  let finish: () => void = () => undefined;
  vi.mocked(resizePhoto).mockImplementationOnce((file) => new Promise((resolve) => (finish = () => resolve(copiesOf(file)))));
  return () => act(async () => finish());
}

describe("a photograph that the phone cannot draw, before Post", () => {
  it("shows its own picture, is written nowhere and sent nowhere, and the others are not opened", async () => {
    const hook = await choose(["a.heic", "b.jpg", "c.heic"]);
    await cannotDraw(hook, ["a.heic", "c.heic"]);
    expect(shown(hook)).toEqual({ "a.heic": thumbs["a.heic"]![0], "b.jpg": undefined, "c.heic": thumbs["c.heic"]![0] });
    expect(opened()).toEqual(["a.heic", "c.heic"]);
    expect(env.sent).toEqual([]);
    expect(written()).toEqual([]);
    expect(hook.result.current.busy).toBe(false);
  });

  it("goes by what the phone cannot draw and not by the name of the file", async () => {
    const hook = await choose(["really-a-heic.jpg"]);
    await cannotDraw(hook, ["really-a-heic.jpg"]);
    expect(shown(hook)["really-a-heic.jpg"]).toBe(thumbs["really-a-heic.jpg"]![0]);
  });

  it("is sent from what was made: opened once, its date read once, and its picture left as it was", async () => {
    const hook = await choose(["a.heic", "b.jpg"]);
    await cannotDraw(hook, ["a.heic"]);
    const before = hook.result.current.previews[0]!.copyUrl;
    env.hold();
    let sending: Promise<void> = Promise.resolve();
    act(() => void (sending = hook.result.current.onSubmit(submitEvent(form()))));
    await vi.waitFor(() => expect(env.sent.map(({ name }) => name).sort()).toEqual(["a.heic", "b.jpg"]));
    await quiet();
    expect(written(), "from Post on they are kept").not.toEqual([]);
    expect(hook.result.current.previews[0]!.copyUrl).toBe(before);
    await act(async () => {
      env.release();
      await sending;
    });
    expect(opened()).toEqual(["a.heic", "b.jpg"]);
    expect(readDay).toHaveBeenCalledTimes(2);
    expect(env.heldAddresses()).toEqual([]);
    expect(written()).toEqual([]);
  });

  it("is waited for when Post comes in the middle, and Post makes the rest ready itself, each opened once", async () => {
    let finishA: () => void = () => undefined;
    // One at a time, as the real one does.
    vi.mocked(resizePhoto).mockImplementation(
      oneAtATime((file: Blob) =>
        (file as File).name === "a.heic" ? new Promise<ReturnType<typeof copiesOf>>((resolve) => (finishA = () => resolve(copiesOf(file)))) : Promise.resolve(copiesOf(file)),
      ),
    );
    const hook = await choose(["b.heic", "a.heic"]);
    // The second tile was the first to say so. Post begins with the first photograph.
    await cannotDraw(hook, ["a.heic", "b.heic"]);
    act(() => void hook.result.current.onSubmit(submitEvent(form())));
    await quiet();
    expect(env.saved()).toEqual([]);
    await act(async () => finishA());
    await vi.waitFor(() => expect(env.saved().sort()).toEqual(["a.heic", "b.heic"]));
    expect(opened()).toEqual(["a.heic", "b.heic"]);
    await vi.waitFor(() => expect(env.heldAddresses()).toEqual([]));
  });

  it("starts nothing when its tile is drawn again, during a send or after one", async () => {
    failNames = ["a.heic"];
    const hook = await choose(["a.heic"]);
    await cannotDraw(hook, ["a.heic"]);
    await cannotDraw(hook, ["a.heic"]);
    env.hold();
    let sending: Promise<void> = Promise.resolve();
    act(() => void (sending = hook.result.current.onSubmit(submitEvent(form()))));
    await vi.waitFor(() => expect(env.sent).toHaveLength(1));
    await cannotDraw(hook, ["a.heic"]);
    await act(async () => {
      env.release();
      await sending;
    });
    await cannotDraw(hook, ["a.heic"]);
    expect(hook.result.current.submitLabel).toBe(copy.upload.retry(1));
    expect(opened()).toEqual(["a.heic"]);
  });

  it("starts nothing during a send for one that is ready and waits for its turn", async () => {
    const names = ["a.heic", "b.heic", "c.heic"];
    const hook = await choose(names);
    env.hold();
    act(() => void hook.result.current.onSubmit(submitEvent(form())));
    await vi.waitFor(() => expect(opened()).toEqual(names));
    await quiet();
    expect(env.sent).toHaveLength(2);
    await cannotDraw(hook, ["c.heic"]);
    expect(opened()).toEqual(names);
    await act(async () => env.release());
    await vi.waitFor(() => expect(env.saved().sort()).toEqual(names));
  });
});

describe("a photograph that goes before it is posted", () => {
  it("takes its picture with it when it is taken out, and the others keep their own", async () => {
    const hook = await choose(["a.heic", "b.heic", "c.heic"]);
    await cannotDraw(hook, ["a.heic", "b.heic", "c.heic"]);
    act(() => hook.result.current.onRemove(idOf(hook, "b.heic")));
    expect(shown(hook)).toEqual({ "a.heic": thumbs["a.heic"]![0], "c.heic": thumbs["c.heic"]![0] });
    expect(env.heldAddresses()).toHaveLength(4);
    await post(hook);
    expect(env.saved()).toEqual(["a.heic", "c.heic"]);
  });

  it.each([
    ["is taken out", (hook: Hook) => ["a.heic", "b.heic"].forEach((name) => hook.result.current.onRemove(idOf(hook, name)))],
    ["is chosen in a window that is closed", (hook: Hook) => hook.result.current.onClosed()],
    ["belongs to a member who leaves the member pages", (hook: Hook) => hook.unmount()],
    ["belongs to a member who signs out", (hook: Hook) => (hook.result.current.stop(), hook.unmount())],
    ["belongs to another member than the one now signed in", (hook: Hook) => hook.rerender({ memberId: B })],
  ])("is let go of when it %s: its addresses are free, one that waits is not opened, and none comes back", async (_, goes) => {
    const finishA = slowly();
    const hook = await choose(["a.heic", "b.heic"]);
    await cannotDraw(hook, ["a.heic", "b.heic"]);
    act(() => goes(hook));
    await quiet();
    expect(env.heldAddresses()).toEqual([]);
    await finishA();
    await quiet();
    expect(opened()).toEqual(["a.heic"]);
    expect(env.heldAddresses()).toEqual([]);
    expect(written()).toEqual([]);
  });

  it("is never sent by the next opening of the app", async () => {
    const hook = await choose(["a.heic"]);
    await cannotDraw(hook, ["a.heic"]);
    hook.unmount();
    device.close(store);
    store = device.open();
    const next = await choose([]);
    await quiet();
    expect(next.result.current.previews).toEqual([]);
    expect(env.sent).toEqual([]);
  });

  it("is dropped at sign-out at once, though the page is still there for a moment", async () => {
    const hook = await choose(["a.heic", "b.heic"]);
    const finishA = slowly();
    await cannotDraw(hook, ["a.heic", "b.heic"]);
    act(() => hook.result.current.stop());
    await finishA();
    await quiet();
    expect(opened()).toEqual(["a.heic"]);
    expect(shown(hook)).toEqual({ "a.heic": undefined, "b.heic": undefined });
  });
});

describe("a photograph that cannot be made ready before Post", () => {
  it("keeps the sign and says nothing when the decoder does not arrive, and is added once it does", async () => {
    vi.mocked(resizePhoto).mockRejectedValueOnce(new HeicFailure("notLoaded"));
    const hook = await choose(["a.heic"]);
    await cannotDraw(hook, ["a.heic"]);
    expect(hook.result.current.previews[0]).toMatchObject({ copyUrl: undefined, status: "idle", error: null });
    expect(hook.result.current.submitEnabled).toBe(true);
    expect(reported).toEqual([]);
    await post(hook);
    expect(env.saved()).toEqual(["a.heic"]);
    expect(reported).toEqual([]);
  });

  it("is explained at Post and not before, reported once, opened once, with no Retry", async () => {
    vi.mocked(resizePhoto).mockRejectedValue(new HeicFailure("unreadable"));
    const hook = await choose(["broken.heic"]);
    await cannotDraw(hook, ["broken.heic"]);
    expect(hook.result.current.previews[0]).toMatchObject({ copyUrl: undefined, status: "idle", error: null });
    expect(reported).toEqual([]);
    await post(hook);
    expect(hook.result.current.previews[0]).toMatchObject({ copyUrl: undefined, status: "error", error: copy.upload.heic });
    expect(hook.result.current.submitEnabled).toBe(false);
    expect(opened()).toEqual(["broken.heic"]);
    expect(reported).toEqual([{ area: "upload", step: "heic", code: "heic_unreadable" }]);
  });
});
