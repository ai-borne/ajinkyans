import { fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshPage, openFirst, shown, viewerUrl } from "@/screen-test/viewer-page";

beforeEach(freshPage);
afterEach(() => vi.unstubAllGlobals());

function touch(x: number, y: number) {
  return { clientX: x, clientY: y };
}

describe("ArchiveLightbox gestures", () => {
  const stage = () => shown().parentElement!;

  it("does nothing for a short swipe", async () => {
    await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(200, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(170, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("moves one photograph for a long swipe left, and back for a long swipe right", async () => {
    await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(250, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(50, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
    fireEvent.touchStart(stage(), { touches: [touch(50, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(250, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("does not wrap past the first photograph", async () => {
    await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(50, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(300, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("zooms with two fingers, never below 1x or above 4x, and does not swipe while zoomed", async () => {
    await openFirst();
    const pinch = (from: number, to: number) => {
      fireEvent.touchStart(stage(), { touches: [touch(100, 100), touch(100 + from, 100)] });
      fireEvent.touchMove(stage(), { touches: [touch(100, 100), touch(100 + to, 100)] });
    };
    pinch(100, 200);
    expect(shown().style.transform).toContain("scale(2)");
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    pinch(100, 5000);
    expect(shown().style.transform).toContain("scale(4)");
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    fireEvent.touchStart(stage(), { touches: [touch(250, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(50, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    pinch(100, 1);
    expect(shown().style.transform).toContain("scale(1)");
  });

  it("starts the next photograph at 1x", async () => {
    const { user } = await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(100, 100), touch(200, 100)] });
    fireEvent.touchMove(stage(), { touches: [touch(100, 100), touch(300, 100)] });
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    await user.keyboard("{ArrowRight}");
    expect(shown().style.transform).toContain("scale(1)");
  });
});

describe("ArchiveLightbox double tap", () => {
  const stage = () => shown().parentElement!;
  const tap = (x = 120, y = 120) => {
    fireEvent.touchStart(stage(), { touches: [touch(x, y)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(x, y)], touches: [] });
  };

  async function openWithLike() {
    const onLike = vi.fn();
    await openFirst({ onLike });
    return onLike;
  }

  it("likes the photograph on a quick double tap, once, and stays on the same photograph", async () => {
    const onLike = await openWithLike();
    tap();
    expect(onLike).not.toHaveBeenCalled();
    tap(130, 125);
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("starts afresh after a double tap, so a third tap is not a second like", async () => {
    const onLike = await openWithLike();
    tap();
    tap();
    tap();
    expect(onLike).toHaveBeenCalledTimes(1);
  });

  it("never counts a pinch, a swipe, or two taps far apart as a double tap", async () => {
    const onLike = await openWithLike();
    fireEvent.touchStart(stage(), { touches: [touch(100, 100), touch(200, 100)] });
    fireEvent.touchMove(stage(), { touches: [touch(100, 100), touch(210, 100)] });
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    tap(100, 100);
    expect(onLike).not.toHaveBeenCalled();
    tap(300, 300);
    expect(onLike).not.toHaveBeenCalled();
    fireEvent.touchStart(stage(), { touches: [touch(300, 300)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(320, 300)], touches: [] });
    expect(onLike).not.toHaveBeenCalled();
  });

  it("does nothing on a double tap when the screen hands it no like, as on the family view", async () => {
    await openFirst();
    tap();
    tap();
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });
});
