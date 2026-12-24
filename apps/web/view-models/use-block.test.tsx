import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { MEMBER_PATHS } from "@/lib/member-nav";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useBlock } from "./use-block";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const uploader: { id: string; name: string | null } = { id: "22222222-2222-4222-8222-222222222222", name: "Meera" };

function ready(answer: FakeAnswer | (() => Promise<FakeAnswer>) = {}, options?: { leaveTo?: string }, member = uploader) {
  const database = fakeSupabase({ member_blocks: answer });
  const { Providers, queries } = withProviders(database.client);
  const invalidate = vi.spyOn(queries, "invalidateQueries");
  const hook = renderHook(() => useBlock(member, options), { wrapper: Providers });
  return { database, invalidate, ...hook };
}

beforeEach(() => {
  push.mockClear();
  photos = fakeDevicePhotos();
});

describe("useBlock", () => {
  it("names the member, or the content file's stand-in when the name is not known", () => {
    expect(ready().result.current.name).toBe("Meera");
    expect(ready({}, undefined, { ...uploader, name: null }).result.current.name).toBe(copy.block.someone);
  });

  it("asks before blocking, and a cancel sends nothing", () => {
    const { database, result } = ready();
    expect(result.current.confirming).toBe(false);
    act(() => result.current.ask());
    expect(result.current.confirming).toBe(true);
    act(() => result.current.cancel());
    expect(result.current.confirming).toBe(false);
    expect(database.asked).toEqual([]);
  });

  it("sends only the member's id, is busy meanwhile, then says so and reads the photographs again", async () => {
    const answer = held<FakeAnswer>();
    const { database, invalidate, result } = ready(() => answer.promise);
    act(() => result.current.ask());
    let blocking: Promise<void> = Promise.resolve();
    act(() => {
      blocking = result.current.block();
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      answer.release({});
      await blocking;
    });
    expect(database.asked).toEqual([
      ["member_blocks"],
      ["member_blocks", "upsert", { blocked_id: uploader.id }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true }],
    ]);
    expect(result.current.busy).toBe(false);
    expect(result.current.done).toBe(true);
    expect(result.current.confirming).toBe(false);
    expect(result.current.message).toBe(copy.block.blocked("Meera"));
    expect(invalidate).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("takes every photograph of theirs off the device before it says so, and nobody else's", async () => {
    const forgetting = held<undefined>();
    photos.forgetAllBy.mockReturnValue(forgetting.promise);
    const { result } = ready();
    let blocking: Promise<void> = Promise.resolve();
    act(() => {
      blocking = result.current.block();
    });
    await vi.waitFor(() => expect(photos.forgetAllBy.mock.calls).toEqual([[uploader.id]]));
    expect(result.current.done).toBe(false);
    await act(async () => {
      forgetting.release(undefined);
      await blocking;
    });
    expect(result.current.done).toBe(true);
    expect(photos.clear).not.toHaveBeenCalled();
  });

  it("leaves a page that can no longer be shown for the place it is told to", async () => {
    const { result } = ready({}, { leaveTo: MEMBER_PATHS.feed });
    await act(() => result.current.block());
    expect(push).toHaveBeenCalledWith(MEMBER_PATHS.feed);
  });

  it("says, from the content file, that a refused block was not saved, and reads nothing again", async () => {
    for (const answer of [{ error: { message: "denied" } }, "throws"] as const) {
      const { invalidate, result, unmount } = ready(answer, { leaveTo: MEMBER_PATHS.feed });
      await act(() => result.current.block());
      expect(result.current.done).toBe(false);
      expect(result.current.busy).toBe(false);
      expect(result.current.message).toBe(copy.block.failed);
      expect(invalidate).not.toHaveBeenCalled();
      expect(photos.forgetAllBy).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("sends nothing twice while one block is on its way, and nothing without a session", async () => {
    const answer = held<FakeAnswer>();
    const { database, result } = ready(() => answer.promise);
    act(() => {
      void result.current.block();
      void result.current.block();
    });
    expect(database.asked.filter((call) => call[1] === "upsert")).toHaveLength(1);
    await act(async () => answer.release({}));

    const { Providers } = withProviders(null);
    const alone = renderHook(() => useBlock(uploader), { wrapper: Providers });
    await act(() => alone.result.current.block());
    expect(alone.result.current.done).toBe(false);
  });
});
