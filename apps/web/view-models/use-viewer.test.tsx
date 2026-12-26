import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOUBLE_TAP_MS, MAX_SCALE } from "@/lib/viewer-gestures";
import { SHEET_HISTORY_KEY } from "./use-sheet";
import { useViewer } from "./use-viewer";

const size = { width: 400, height: 400 };
const photo = (id: string) => ({ id, alt: id, thumb: `/${id}/thumb`, display: `/${id}/display`, fullSize: `/${id}/full`, size });

function saveData(on: boolean) {
  Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: on } });
}

function viewer(over: Partial<Parameters<typeof useViewer>[0]> = {}) {
  const options = { photo: photo("one"), previous: null, next: null, onPrevious: vi.fn(), onNext: vi.fn(), ...over };
  const hook = renderHook((props: typeof options) => useViewer(props), { initialProps: options });
  // The space the photograph has. The stage hands its element over; here there is only its size.
  hook.result.current.stageRef.current = { getBoundingClientRect: () => ({ left: 0, top: 0, ...size }) } as HTMLDivElement;
  return { ...hook, options };
}

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, "");
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "connection");
});

describe("useViewer: the + and − buttons", () => {
  it("go a step at a time between 1x and 4x, about the middle, and say when there is no further to go", () => {
    const { result } = viewer();
    expect([result.current.canZoomOut, result.current.canZoomIn]).toEqual([false, true]);
    act(() => result.current.zoomOut());
    expect(result.current.zoom.scale).toBe(1);
    const seen: number[] = [];
    for (let press = 0; press < 5; press += 1) {
      act(() => result.current.zoomIn());
      seen.push(result.current.zoom.scale);
    }
    expect(seen).toEqual([2, 3, MAX_SCALE, MAX_SCALE, MAX_SCALE]);
    expect(result.current.zoom.offset).toEqual({ x: 0, y: 0 });
    expect([result.current.canZoomOut, result.current.canZoomIn]).toEqual([true, false]);
  });

  it("begin again at 1x on the next photograph", () => {
    const { result, rerender, options } = viewer();
    act(() => result.current.zoomIn());
    rerender({ ...options, photo: photo("two") });
    expect(result.current.zoom.scale).toBe(1);
    act(() => result.current.zoomIn());
    expect(result.current.zoom.scale).toBe(2);
  });
});

describe("useViewer: the full-size copy", () => {
  it("is asked for only past 2x, and stays asked for however far out the member then goes, so it loads once", () => {
    const { result } = viewer();
    act(() => result.current.zoomIn());
    expect(result.current.wantsFullSize).toBe(false);
    act(() => result.current.zoomIn());
    expect(result.current.wantsFullSize).toBe(true);
    for (let press = 0; press < 3; press += 1) act(() => result.current.zoomOut());
    expect(result.current.wantsFullSize).toBe(true);
  });

  it("is not asked for on the next photograph until that one is zoomed too", () => {
    const { result, rerender, options } = viewer();
    act(() => result.current.zoomIn());
    act(() => result.current.zoomIn());
    rerender({ ...options, photo: photo("two") });
    expect(result.current.wantsFullSize).toBe(false);
  });

  it("is never asked for while the device saves data", () => {
    saveData(true);
    const { result } = viewer();
    for (let press = 0; press < 4; press += 1) act(() => result.current.zoomIn());
    expect(result.current.zoom.scale).toBe(MAX_SCALE);
    expect(result.current.wantsFullSize).toBe(false);
  });
});

describe("useViewer: the controls", () => {
  const press = (hook: ReturnType<typeof viewer>["result"], x = 100, at = 0) => {
    const event = { pointerId: 1, pointerType: "touch", button: 0, clientX: x, clientY: 100, timeStamp: at, currentTarget: {} } as never;
    act(() => hook.current.handlers.onPointerDown(event));
    act(() => hook.current.handlers.onPointerUp(event));
  };

  it("are there from the start, go on a tap and come back on the next, once it is not the first half of a double tap", () => {
    const { result } = viewer();
    expect(result.current.controlsShown).toBe(true);
    press(result);
    expect(result.current.controlsShown).toBe(true);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(result.current.controlsShown).toBe(false);
    press(result, 100, 5000);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(result.current.controlsShown).toBe(true);
  });

  it("stay as they are on a double tap, which likes", () => {
    const onLike = vi.fn();
    const { result } = viewer({ onLike });
    press(result, 100, 0);
    press(result, 105, 120);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS * 2));
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(result.current.controlsShown).toBe(true);
  });

  it("stay while a sheet is over the photograph, even if the tap came just before it", () => {
    const { result } = viewer();
    press(result);
    act(() => window.history.pushState({ [SHEET_HISTORY_KEY]: true }, ""));
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(result.current.controlsShown).toBe(true);
  });

  it("come back when the keyboard moves to one of them", () => {
    const { result } = viewer();
    press(result);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    act(() => result.current.showControls());
    expect(result.current.controlsShown).toBe(true);
  });

  it("stay hidden from one photograph to the next", () => {
    const { result, rerender, options } = viewer();
    press(result);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    rerender({ ...options, photo: photo("two") });
    expect(result.current.controlsShown).toBe(false);
  });
});

describe("useViewer: the arrow keys", () => {
  const press = (key: string) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    act(() => void document.body.dispatchEvent(event));
    return event.defaultPrevented;
  };

  it("move a zoomed photograph, as far as its edge, so a face away from the middle can be reached without a finger", () => {
    const { result } = viewer();
    act(() => result.current.zoomIn());
    expect(press("ArrowRight")).toBe(true);
    expect(result.current.zoom).toEqual({ scale: 2, offset: { x: -100, y: 0 } });
    press("ArrowDown");
    expect(result.current.zoom.offset).toEqual({ x: -100, y: -100 });
    for (let again = 0; again < 5; again += 1) press("ArrowRight");
    expect(result.current.zoom.offset).toEqual({ x: -200, y: -100 });
    press("ArrowLeft");
    press("ArrowUp");
    expect(result.current.zoom.offset).toEqual({ x: -100, y: 0 });
  });

  it("are left to the viewer, to change the photograph, while it is not zoomed", () => {
    const { result } = viewer();
    expect(press("ArrowRight")).toBe(false);
    expect(result.current.zoom.offset).toEqual({ x: 0, y: 0 });
  });

  it("are left to a sheet that is open over it", () => {
    const { result } = viewer();
    act(() => result.current.zoomIn());
    window.history.replaceState({ [SHEET_HISTORY_KEY]: true }, "");
    expect(press("ArrowRight")).toBe(false);
    expect(result.current.zoom.offset).toEqual({ x: 0, y: 0 });
  });
});
