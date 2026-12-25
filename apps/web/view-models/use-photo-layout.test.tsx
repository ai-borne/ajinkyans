import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_LAYOUT_COOKIE } from "@/lib/photo-layout-cookie";
import { usePhotoLayout, usePhotoLayoutChoice } from "./use-photo-layout";

const place = vi.hoisted(() => ({ note: vi.fn(), restore: vi.fn() }));
vi.mock("@/lib/photo-place", async (original) => ({ ...(await original<typeof import("@/lib/photo-place")>()), placeKeeper: () => place }));

const forget = () => (document.cookie = `${PHOTO_LAYOUT_COOKIE}=; path=/; max-age=0`);
beforeEach(() => {
  forget();
  vi.clearAllMocks();
});
afterEach(forget);

describe("choosing how photographs are laid out", () => {
  it("starts from what the server drew, so the first drawing in the browser is the same", () => {
    expect(renderHook(() => usePhotoLayoutChoice("single")).result.current.layout).toBe("single");
    expect(renderHook(() => usePhotoLayoutChoice("grid")).result.current.layout).toBe("grid");
  });

  it("changes at once, is kept for the next visit, and keeps the member's place: noted before, put back after", () => {
    const { result } = renderHook(() => usePhotoLayoutChoice("grid"));
    place.note.mockImplementationOnce(() => expect(result.current.layout).toBe("grid"));
    act(() => result.current.choose("single"));
    expect(result.current.layout).toBe("single");
    expect(document.cookie).toContain(`${PHOTO_LAYOUT_COOKIE}=single`);
    expect(place.note.mock.invocationCallOrder[0]).toBeLessThan(place.restore.mock.invocationCallOrder[0]!);
    act(() => result.current.choose("grid"));
    expect(document.cookie).not.toContain(PHOTO_LAYOUT_COOKIE);
  });

  it("does nothing when the member presses the layout they already have", () => {
    const { result } = renderHook(() => usePhotoLayoutChoice("grid"));
    act(() => result.current.choose("grid"));
    expect(place.note).not.toHaveBeenCalled();
    expect(place.restore).not.toHaveBeenCalled();
  });

  // Safari forgets a cookie that a script has set after seven days, so every visit starts those days again.
  it("keeps Single again on every visit, and writes nothing for the grid", () => {
    renderHook(() => usePhotoLayoutChoice("grid"));
    expect(document.cookie).not.toContain(PHOTO_LAYOUT_COOKIE);
    renderHook(() => usePhotoLayoutChoice("single"));
    expect(document.cookie).toContain(`${PHOTO_LAYOUT_COOKIE}=single`);
    expect(place.restore).not.toHaveBeenCalled();
  });

  it("is the grid for a screen that nobody gave a choice to", () => {
    expect(renderHook(() => usePhotoLayout()).result.current.layout).toBe("grid");
  });
});
