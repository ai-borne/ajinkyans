import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openedPhotoId } from "./lightbox";
import { useLightbox } from "./use-lightbox";

const ids = ["id-a", "id-b", "id-c", "id-d", "id-e"];
const urlAt = (index: number) => `/api/v1/photos/${ids[index]}/image/display?v=1`;

let requested: string[];

beforeEach(() => {
  requested = [];
  // jsdom does not load pictures. This records which addresses the viewer asked the browser to fetch ahead of time.
  vi.stubGlobal(
    "Image",
    class {
      decoding = "";
      set src(value: string) {
        requested.push(value);
      }
    },
  );
  window.history.replaceState(null, "");
});

afterEach(() => vi.unstubAllGlobals());

function lightbox(list: readonly (string | null)[] = ids) {
  return renderHook(({ shown }) => useLightbox({ ids: shown, urlAt }), { initialProps: { shown: list } });
}

function key(name: string) {
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: name, cancelable: true })));
}

describe("useLightbox preloading", () => {
  it("preloads the next and the previous photograph's display picture when one opens", () => {
    const { result } = lightbox();
    act(() => result.current.open("id-c"));
    expect(requested).toEqual([urlAt(3), urlAt(1)]);
  });

  it("preloads only the one neighbour at either end, and none when it is the only photograph", () => {
    const first = lightbox();
    act(() => first.result.current.open("id-a"));
    expect(requested).toEqual([urlAt(1)]);
    requested.length = 0;
    const only = lightbox(["id-a"]);
    act(() => only.result.current.open("id-a"));
    expect(requested).toEqual([]);
  });

  it("preloads the new neighbours as the viewer moves, and never asks for the same picture twice", () => {
    const { result } = lightbox();
    act(() => result.current.open("id-b"));
    expect(requested).toEqual([urlAt(2), urlAt(0)]);
    act(() => result.current.next());
    expect(requested).toEqual([urlAt(2), urlAt(0), urlAt(3), urlAt(1)]);
    act(() => result.current.previous());
    act(() => result.current.next());
    expect(requested).toEqual([urlAt(2), urlAt(0), urlAt(3), urlAt(1)]);
  });

  it("preloads nothing while the viewer is closed", () => {
    lightbox();
    expect(requested).toEqual([]);
  });
});

describe("useLightbox history", () => {
  it("adds exactly one history entry per open, however far the viewer moves", () => {
    const { result } = lightbox();
    const push = vi.spyOn(window.history, "pushState");
    act(() => result.current.open("id-a"));
    act(() => result.current.next());
    act(() => result.current.next());
    act(() => result.current.previous());
    key("ArrowRight");
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("keeps only the open photograph's id in the entry, and follows the viewer to the next photograph", () => {
    const { result } = lightbox();
    act(() => result.current.open("id-a"));
    expect(openedPhotoId(window.history.state)).toBe("id-a");
    act(() => result.current.next());
    expect(openedPhotoId(window.history.state)).toBe("id-b");
    expect(window.location.href).toBe(new URL("/", window.location.href).href);
  });

  it("closes when the back button is pressed", async () => {
    const { result } = lightbox();
    act(() => result.current.open("id-b"));
    expect(result.current.index).toBe(1);
    act(() => window.history.back());
    await waitFor(() => expect(result.current.index).toBeNull());
    expect(openedPhotoId(window.history.state)).toBeNull();
  });

  it("closes with the close action and with Escape by taking the same step back, leaving no entry of ours behind", async () => {
    const { result } = lightbox();
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back");
    act(() => result.current.open("id-b"));
    act(() => result.current.close());
    await waitFor(() => expect(result.current.index).toBeNull());
    expect(openedPhotoId(window.history.state)).toBeNull();
    act(() => result.current.open("id-c"));
    key("Escape");
    await waitFor(() => expect(result.current.index).toBeNull());
    expect(openedPhotoId(window.history.state)).toBeNull();
    // One entry added per open, and exactly one step back per close.
    expect(push).toHaveBeenCalledTimes(2);
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("does not touch the history when closed with nothing open", () => {
    const { result } = lightbox();
    const back = vi.spyOn(window.history, "back");
    act(() => result.current.close());
    expect(back).not.toHaveBeenCalled();
  });

  it("opens the same photograph again on forward, and ignores an id that is not in the list", async () => {
    const { result } = lightbox();
    act(() => result.current.open("id-c"));
    act(() => window.history.back());
    await waitFor(() => expect(result.current.index).toBeNull());
    act(() => window.history.forward());
    await waitFor(() => expect(result.current.index).toBe(2));
    act(() => window.history.back());
    await waitFor(() => expect(result.current.index).toBeNull());
    act(() => window.history.pushState({ lightbox: "id-not-here" }, ""));
    act(() => void window.dispatchEvent(new PopStateEvent("popstate", { state: { lightbox: "id-not-here" } })));
    expect(result.current.index).toBeNull();
  });

  it("opens nothing, and adds no entry, for an id that is not in the list", () => {
    const { result } = lightbox();
    const push = vi.spyOn(window.history, "pushState");
    act(() => result.current.open("id-not-here"));
    expect(result.current.index).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("useLightbox moves", () => {
  it("moves with the arrow keys, stops at both ends, and says which way is open", () => {
    const { result } = lightbox();
    act(() => result.current.open("id-a"));
    expect([result.current.hasPrevious, result.current.hasNext]).toEqual([false, true]);
    key("ArrowLeft");
    expect(result.current.index).toBe(0);
    key("ArrowRight");
    expect(result.current.index).toBe(1);
    for (let step = 0; step < 10; step += 1) key("ArrowRight");
    expect(result.current.index).toBe(4);
    expect([result.current.hasPrevious, result.current.hasNext]).toEqual([true, false]);
  });

  it("ignores the keys when the viewer is closed", () => {
    const { result } = lightbox();
    key("ArrowRight");
    expect(result.current.index).toBeNull();
  });

  it("stays on the open photograph when more come in before it", () => {
    const { result, rerender } = lightbox(["id-a", "id-c"]);
    act(() => result.current.open("id-c"));
    rerender({ shown: ["id-a", "id-b", "id-c"] });
    expect(result.current.index).toBe(2);
    act(() => result.current.previous());
    expect(result.current.index).toBe(1);
  });

  it("stops before a photograph still on its way, and goes on to it, never past it, once it has come", () => {
    const { result, rerender } = lightbox(["id-a", null, "id-c"]);
    act(() => result.current.open("id-a"));
    expect(result.current.hasNext).toBe(false);
    key("ArrowRight");
    expect(result.current.index).toBe(0);
    rerender({ shown: ["id-a", "id-b", "id-c"] });
    expect(result.current.hasNext).toBe(true);
    key("ArrowRight");
    expect(result.current.index).toBe(1);
  });
});
