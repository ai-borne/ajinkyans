import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { HeicFailure } from "@/lib/heic-failure";
import { resizePhoto } from "@/lib/photo-resizer";
import { withProviders } from "@/screen-test/fake-supabase";
import { copiesOf, form, photo, stubUploadEnvironment, submitEvent } from "./upload-hook-fixtures";
import { useUpload } from "./use-upload";

// The small copy of every photograph made at Post, through the whole upload: nothing is opened for it alone, and every address made for one
// is let go of. One that the phone cannot draw has it before Post (use-early-copies.test.tsx). Which of the two pictures a tile shows is in
// components/upload-picker.test.tsx.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/providers", () => ({
  useSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "member-token" } } }) } }),
}));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));

const NAMES = ["a.heic", "b.heic", "c.heic"];
let env: ReturnType<typeof stubUploadEnvironment>;
let failNames: string[];
/** The small copies made of each photograph, in turn. */
let thumbs: Record<string, Blob[]>;

beforeEach(() => {
  [failNames, thumbs] = [[], {}];
  env = stubUploadEnvironment(() => failNames);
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

function choose(names: string[]) {
  const hook = renderHook(() => useUpload(), { wrapper: withProviders(null).Providers });
  act(() => hook.result.current.onFiles(names.map((name) => photo(name))));
  return hook;
}
type Hook = ReturnType<typeof choose>;

const post = ({ result }: Hook) => act(() => result.current.onSubmit(submitEvent(form())));
/** Posts, and leaves the send waiting for the server. */
async function postAndHold({ result }: Hook) {
  env.hold();
  let sending: Promise<void> = Promise.resolve();
  act(() => void (sending = result.current.onSubmit(submitEvent(form()))));
  return async () => {
    await act(async () => {
      env.release();
      await sending;
    });
  };
}
const shown = ({ result }: Hook) => Object.fromEntries(result.current.previews.map(({ name, copyUrl }) => [name, env.pictureAt(copyUrl)]));

describe("the small copy of a photograph", () => {
  it("is not made before Post while the phone draws the photograph: nothing is opened for it", async () => {
    const hook = choose(NAMES);
    await act(async () => undefined);
    expect(resizePhoto).not.toHaveBeenCalled();
    expect(hook.result.current.previews.map(({ copyUrl }) => copyUrl)).toEqual([undefined, undefined, undefined]);
  });

  it("is each photograph's own small copy, there before it is added, and opened once", async () => {
    const hook = choose(NAMES);
    const first = hook.result.current.previews.map(({ previewUrl }) => previewUrl);
    const finish = await postAndHold(hook);
    await act(() => vi.waitFor(() => expect(env.sent).toHaveLength(2)));
    await vi.waitFor(() => expect(shown(hook)).toEqual({ "a.heic": thumbs["a.heic"]![0], "b.heic": thumbs["b.heic"]![0], "c.heic": thumbs["c.heic"]![0] }));
    expect(hook.result.current.previews.map(({ previewUrl }) => previewUrl)).toEqual(first);
    await finish();
    expect(resizePhoto).toHaveBeenCalledTimes(3);
    expect(hook.result.current.previews).toEqual([]);
    expect(env.heldAddresses()).toEqual([]);
  });

  it("is not there for a broken one, which keeps its explanation and gets no Retry", async () => {
    vi.mocked(resizePhoto).mockRejectedValue(new HeicFailure("unreadable"));
    const hook = choose(["broken.heic"]);
    await post(hook);
    expect(hook.result.current.previews[0]).toMatchObject({ copyUrl: undefined, status: "error", error: copy.upload.heic });
    expect(hook.result.current.submitEnabled).toBe(false);
    act(() => hook.result.current.onClosed());
    expect(env.heldAddresses()).toEqual([]);
  });

  it("is made for no photograph taken out while it was being made ready, which does not come back", async () => {
    let finishA: () => void = () => undefined;
    vi.mocked(resizePhoto).mockImplementation((file) =>
      (file as File).name === "a.heic" ? new Promise((resolve) => (finishA = () => resolve(copiesOf(file)))) : Promise.resolve(copiesOf(file)),
    );
    const hook = choose(["a.heic", "b.heic"]);
    const finish = await postAndHold(hook);
    await vi.waitFor(() => expect(resizePhoto).toHaveBeenCalledOnce());
    act(() => hook.result.current.onRemove(hook.result.current.previews[0]!.id));
    await act(async () => finishA());
    await act(() => vi.waitFor(() => expect(env.sent).toHaveLength(1)));
    expect(hook.result.current.previews.map(({ name }) => name)).toEqual(["b.heic"]);
    // The two chosen and the copy of b.
    expect(env.revoked).toEqual(["blob:photo-1"]);
    expect(env.heldAddresses()).toEqual(["blob:photo-2", "blob:photo-3"]);
    await finish();
    expect(env.heldAddresses()).toEqual([]);
  });

  it("is the newest copy after a retry that had to make it again, with one address held for it", async () => {
    failNames = ["a.heic"];
    const hook = choose(["a.heic"]);
    await post(hook);
    await post(hook);
    expect(thumbs["a.heic"]).toHaveLength(2);
    expect(shown(hook)).toEqual({ "a.heic": thumbs["a.heic"]![1] });
    expect(env.heldAddresses()).toHaveLength(2);
    act(() => hook.result.current.onRemove(hook.result.current.previews[0]!.id));
    expect(env.heldAddresses()).toEqual([]);
  });

  it("stays while its photograph waits for a Retry with the sheet closed, and goes when the member pages are left", async () => {
    failNames = ["a.heic"];
    const hook = choose(["a.heic"]);
    await post(hook);
    act(() => hook.result.current.onClosed());
    expect(shown(hook)).toEqual({ "a.heic": thumbs["a.heic"]![0] });
    hook.unmount();
    expect(env.heldAddresses()).toEqual([]);
  });

  it("gets no address when it is ready only after the member pages were left", async () => {
    let finishA: () => void = () => undefined;
    vi.mocked(resizePhoto).mockImplementation((file) => new Promise((resolve) => (finishA = () => resolve(copiesOf(file)))));
    const hook = choose(["a.heic"]);
    void (await postAndHold(hook));
    await vi.waitFor(() => expect(resizePhoto).toHaveBeenCalledOnce());
    hook.unmount();
    await act(async () => finishA());
    expect(env.heldAddresses()).toEqual([]);
  });
});
