import { act, renderHook } from "@testing-library/react";
import type { MutableRefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { photo, stubUploadEnvironment } from "./upload-hook-fixtures";
import { useUploadQueue } from "./use-upload-queue";

let env: ReturnType<typeof stubUploadEnvironment>;
let busyRef: MutableRefObject<boolean>;

beforeEach(() => {
  env = stubUploadEnvironment(() => []);
  busyRef = { current: false };
});
afterEach(() => vi.unstubAllGlobals());

function queue(extra: Partial<Parameters<typeof useUploadQueue>[0]> = {}) {
  return renderHook(() => useUploadQueue({ busyRef, ...extra }));
}

describe("useUploadQueue", () => {
  it("starts empty", () => {
    const { result } = queue();
    expect(result.current.items).toEqual([]);
    expect(result.current.rows).toEqual([]);
    expect(result.current.previews).toEqual([]);
  });

  it("adds chosen photographs in order, each with its own preview address", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg"), photo("b.jpg")]));
    expect(result.current.items.map((item) => [item.file.name, item.previewUrl])).toEqual([
      ["a.jpg", "blob:photo-1"],
      ["b.jpg", "blob:photo-2"],
    ]);
    expect(result.current.previews.map((item) => item.status)).toEqual(["idle", "idle"]);
  });

  it("ignores an empty choice and ignores any choice while a send is in progress", () => {
    const { result } = queue();
    act(() => result.current.onFiles([]));
    expect(result.current.items).toEqual([]);
    busyRef.current = true;
    act(() => result.current.onFiles([photo("a.jpg")]));
    expect(result.current.items).toEqual([]);
  });

  it("remove hands back what is left and lets go of the removed preview address", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg"), photo("b.jpg")]));
    const first = result.current.items[0]!.id;
    let left: ReturnType<typeof result.current.remove> = null;
    act(() => {
      left = result.current.remove(first);
    });
    expect(left!.items.map((item) => item.file.name)).toEqual(["b.jpg"]);
    expect(result.current.items.map((item) => item.file.name)).toEqual(["b.jpg"]);
    expect(env.revoked).toEqual(["blob:photo-1"]);
  });

  it("remove does nothing and returns null while a send is in progress", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg")]));
    busyRef.current = true;
    let left: ReturnType<typeof result.current.remove> | undefined;
    act(() => {
      left = result.current.remove(result.current.items[0]!.id);
    });
    expect(left).toBeNull();
    expect(result.current.items).toHaveLength(1);
  });

  it("lets a photograph go during a send when the send has not reached it, tells the sender, and frees only its preview", () => {
    const removed: string[] = [];
    const { result } = queue({ removableWhileBusy: (id) => id.includes(":b.jpg:"), onRemoved: (id) => removed.push(id) });
    act(() => result.current.onFiles([photo("a.jpg"), photo("b.jpg"), photo("c.jpg")]));
    busyRef.current = true;
    const [a, b] = result.current.items;
    let blocked: ReturnType<typeof result.current.remove> | undefined;
    let allowed: ReturnType<typeof result.current.remove> | undefined;
    act(() => {
      blocked = result.current.remove(a!.id);
      allowed = result.current.remove(b!.id);
    });
    expect(blocked).toBeNull();
    expect(allowed!.items.map((item) => item.file.name)).toEqual(["a.jpg", "c.jpg"]);
    expect(removed).toEqual([b!.id]);
    expect(env.revoked).toEqual(["blob:photo-2"]);
  });

  it("does not tell the sender about a removal that was refused", () => {
    const removed: string[] = [];
    const { result } = queue({ removableWhileBusy: () => false, onRemoved: (id) => removed.push(id) });
    act(() => result.current.onFiles([photo("a.jpg")]));
    busyRef.current = true;
    act(() => void result.current.remove(result.current.items[0]!.id));
    expect(removed).toEqual([]);
    expect(env.revoked).toEqual([]);
  });

  it("drops a progress row when its photograph is removed", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg"), photo("b.jpg")]));
    const [a, b] = result.current.items;
    act(() =>
      result.current.setRows([
        { id: a!.id, name: "a.jpg", status: "done", error: null },
        { id: b!.id, name: "b.jpg", status: "error", error: "x" },
      ]),
    );
    act(() => void result.current.remove(b!.id));
    expect(result.current.rows.map((row) => row.id)).toEqual([a!.id]);
  });

  it("release lets go of every preview address and empties the list", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg"), photo("b.jpg")]));
    const snapshot = result.current.items;
    act(() => result.current.release(snapshot));
    expect(env.revoked.sort()).toEqual(["blob:photo-1", "blob:photo-2"]);
    expect(result.current.items).toEqual([]);
    expect(result.current.rows).toEqual([]);
  });

  it("release keeps the photographs it was not given, with what is said of them", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg"), photo("b.heic")]));
    const [a, b] = result.current.items;
    act(() =>
      result.current.setRows([
        { id: a!.id, name: "a.jpg", status: "done", error: null },
        { id: b!.id, name: "b.heic", status: "error", error: "x", failure: "cannotWork" },
      ]),
    );
    act(() => result.current.release([a!]));
    expect(env.revoked).toEqual(["blob:photo-1"]);
    expect(result.current.previews.map(({ name, error }) => [name, error])).toEqual([["b.heic", "x"]]);
  });

  it("lets go of the remaining preview addresses when the page is left", () => {
    const hook = queue();
    act(() => hook.result.current.onFiles([photo("a.jpg")]));
    hook.unmount();
    expect(env.revoked).toEqual(["blob:photo-1"]);
  });

  describe("the small copy of a photograph, once it is made", () => {
    const thumb = () => new Blob(["small"], { type: "image/jpeg" });
    function two() {
      const hook = queue();
      act(() => hook.result.current.onFiles([photo("a.heic"), photo("b.heic")]));
      return { ...hook, a: hook.result.current.items[0]!, b: hook.result.current.items[1]! };
    }

    it("gets an address of its own beside the first one, on that photograph only", () => {
      const { result, b } = two();
      const small = thumb();
      act(() => result.current.showCopy(b.id, small));
      expect(result.current.previews.map(({ previewUrl, copyUrl }) => [previewUrl, copyUrl])).toEqual([
        ["blob:photo-1", undefined],
        ["blob:photo-2", "blob:photo-3"],
      ]);
      expect(env.pictureAt("blob:photo-3")).toBe(small);
      expect(env.revoked).toEqual([]);
    });

    it("takes the place of an earlier one, which is let go of", () => {
      const { result, a } = two();
      act(() => result.current.showCopy(a.id, thumb()));
      act(() => result.current.showCopy(a.id, thumb()));
      expect(result.current.previews[0]!.copyUrl).toBe("blob:photo-4");
      expect(env.revoked).toEqual(["blob:photo-3"]);
    });

    it("keeps its address when the same one is given again, as at Post, so the picture does not blink", () => {
      const { result, a } = two();
      const small = thumb();
      act(() => result.current.showCopy(a.id, small));
      act(() => result.current.showCopy(a.id, small));
      expect(result.current.previews[0]!.copyUrl).toBe("blob:photo-3");
      expect(env.revoked).toEqual([]);
    });

    it("is let go of with its photograph, even when that is released from a list taken before it was made", () => {
      const { result, a, b } = two();
      const before = result.current.items;
      act(() => result.current.showCopy(a.id, thumb()));
      act(() => result.current.showCopy(b.id, thumb()));
      act(() => void result.current.remove(a.id));
      expect(env.heldAddresses()).toEqual(["blob:photo-2", "blob:photo-4"]);
      act(() => result.current.release(before));
      expect(env.heldAddresses()).toEqual([]);
    });

    it("is not missed when it is made in the same moment as its photograph goes, before the screen is drawn again", () => {
      const { result, a, b } = two();
      act(() => {
        result.current.showCopy(a.id, thumb());
        result.current.release([a]);
        result.current.remove(b.id);
        result.current.showCopy(b.id, thumb());
      });
      expect(result.current.items).toEqual([]);
      expect(env.heldAddresses()).toEqual([]);
    });

    it("gets no address, and brings nothing back, for a photograph that is gone or a page that was left", () => {
      const { result, unmount, a, b } = two();
      act(() => void result.current.remove(a.id));
      act(() => result.current.showCopy(a.id, thumb()));
      expect(result.current.items.map(({ id }) => id)).toEqual([b.id]);
      act(() => result.current.showCopy(b.id, thumb()));
      unmount();
      result.current.showCopy(b.id, thumb());
      expect(env.heldAddresses()).toEqual([]);
      expect(env.pictureAt("blob:photo-4")).toBeUndefined();
    });
  });

  it("never hands a removed photograph's id to a later one", () => {
    const { result } = queue();
    act(() => result.current.onFiles([photo("a.jpg")]));
    const first = result.current.items[0]!.id;
    act(() => void result.current.remove(first));
    act(() => result.current.onFiles([photo("c.jpg")]));
    expect(result.current.items[0]!.id).not.toBe(first);
  });
});

