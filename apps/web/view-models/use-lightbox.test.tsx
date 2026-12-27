import { act, renderHook, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openedPhotoId } from "./lightbox";
import { useLightbox } from "./use-lightbox";

const ids = ["id-a", "id-b", "id-c", "id-d", "id-e"];

beforeEach(() => window.history.replaceState(null, ""));

function lightbox(list: readonly (string | null)[] = ids) {
  return renderHook(({ shown }) => useLightbox(shown), { initialProps: { shown: list } });
}

function key(name: string) {
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: name, cancelable: true })));
}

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

  it("closes on a press that comes the moment it is drawn, before anything else has run", async () => {
    const { result } = renderHook(() => {
      const viewer = useLightbox(ids);
      const { index, close } = viewer;
      useLayoutEffect(() => {
        if (index != null) close();
      }, [index, close]);
      return viewer;
    });
    act(() => result.current.open("id-b"));
    await waitFor(() => expect(result.current.index).toBeNull());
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
  it("moves with the arrow keys and stops at both ends", () => {
    const { result } = lightbox();
    act(() => result.current.open("id-a"));
    key("ArrowLeft");
    expect(result.current.index).toBe(0);
    key("ArrowRight");
    expect(result.current.index).toBe(1);
    for (let step = 0; step < 10; step += 1) key("ArrowRight");
    expect(result.current.index).toBe(4);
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
    key("ArrowRight");
    expect(result.current.index).toBe(0);
    rerender({ shown: ["id-a", "id-b", "id-c"] });
    key("ArrowRight");
    expect(result.current.index).toBe(1);
  });
});
