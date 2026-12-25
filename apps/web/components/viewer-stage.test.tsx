import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { carried, fingers, freshPage, openFirst, shown, stage, viewerFullSize, viewerThumb, viewerUrl, zoomed } from "@/screen-test/viewer-page";

const box = { left: 0, top: 0, width: 400, height: 300 } as DOMRect;
const pictures = () => [...stage().querySelectorAll("img")].map((picture) => picture.getAttribute("src"));
const photograph = () => shown().closest<HTMLElement>("[data-viewer-photo]")!;

function reduceMotion(on: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: on && query.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} }));
}

beforeEach(() => {
  freshPage();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(box);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "connection");
});

describe("the picture in the viewer", () => {
  it("is the stored thumbnail at once, under the screen-size copy, which shows once it has come", async () => {
    await openFirst();
    const [thumb, display] = [...photograph().querySelectorAll("img")];
    expect([thumb, display].map((picture) => picture!.getAttribute("src"))).toEqual([viewerThumb(0), viewerUrl(0)]);
    expect(thumb).not.toHaveClass("opacity-0");
    expect(thumb).toHaveAttribute("alt", "");
    expect(display).toHaveClass("opacity-0");
    fireEvent.load(display!);
    expect(display).not.toHaveClass("opacity-0");
  });

  it("stays the thumbnail, still named, when the screen-size copy does not come, and says so when neither does", async () => {
    await openFirst();
    fireEvent.error(shown());
    expect(shown()).toHaveAttribute("src", viewerThumb(0));
    expect(screen.queryByText(copy.photo.unavailable)).not.toBeInTheDocument();
    fireEvent.error(shown());
    expect(screen.getByText(copy.photo.unavailable)).toBeInTheDocument();
  });

  it("has one neighbour ready on each side, which a screen reader does not meet", async () => {
    const { user } = await openFirst();
    expect(pictures()).toEqual([viewerThumb(0), viewerUrl(0), viewerThumb(1), viewerUrl(1)]);
    await user.keyboard("{ArrowRight}");
    expect(pictures()).toEqual([0, 1, 2].flatMap((n) => [viewerThumb(n), viewerUrl(n)]));
    expect(screen.getAllByRole("img", { name: /Photograph/ })).toHaveLength(1);
  });
});

describe("the room between two photographs", () => {
  const places = () => [...stage().querySelectorAll<HTMLElement>("[data-viewer-photo]")].map((photograph) => photograph.style.transform);
  const [between, betweenPosts] = ["var(--spacing-viewer-gap)", "var(--spacing-viewer-post-gap)"];

  it("is wider on the side where another post begins, so the member sees it coming", async () => {
    const { user } = await openFirst({ edges: { previous: false, next: true } });
    await user.keyboard("{ArrowRight}");
    const [before, , after] = places();
    expect(before).toContain(between);
    expect(after).toContain(betweenPosts);
  });

  it("is the same on both sides inside one post", async () => {
    const { user } = await openFirst();
    await user.keyboard("{ArrowRight}");
    expect(places()).toHaveLength(3);
    for (const place of places()) expect(place).not.toContain(betweenPosts);
  });

  it("does not stop a swipe: it goes on into the next post", async () => {
    await openFirst({ edges: { previous: false, next: true } });
    fingers.swipe([250, 100], [50, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
  });
});

describe("the photograph under a finger", () => {
  it("follows the finger, and springs back when it is let go too soon", async () => {
    await openFirst();
    const still = carried();
    fingers.down([200, 100]);
    fingers.move([160, 100]);
    expect(carried()).toContain("-30px");
    fingers.move([155, 100]);
    expect(carried()).toContain("-35px");
    // Held a while, so it is a short drag and not a flick.
    fireEvent.pointerCancel(stage());
    expect(carried()).toBe(still);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("goes with the finger at once, and moves the rest of the way smoothly", async () => {
    await openFirst();
    expect(photograph()).toHaveClass("transition-transform");
    fingers.down([200, 100]);
    fingers.move([150, 100]);
    expect(photograph()).not.toHaveClass("transition-transform");
    fingers.up([150, 100]);
    expect(photograph()).toHaveClass("transition-transform");
  });

  it("moves without sliding for someone who has asked for less motion", async () => {
    reduceMotion(true);
    await openFirst();
    expect(photograph()).not.toHaveClass("transition-transform");
    for (const picture of stage().querySelectorAll("img")) expect(picture.className).not.toMatch(/transition/);
    fingers.swipe([250, 100], [50, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
  });

  it("moves one photograph for a long swipe left, and back for a long swipe right", async () => {
    await openFirst();
    fingers.swipe([250, 100], [50, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
    fingers.swipe([50, 100], [250, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("stays on the first photograph, which gives a little, when there is none before it", async () => {
    await openFirst();
    fingers.down([50, 100]);
    fingers.move([260, 100]);
    expect(parseFloat(/\+ ([\d.]+)px/.exec(carried())?.[1] ?? "0")).toBeCloseTo(200 / 3);
    fingers.up([260, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("does nothing for a finger going up or down", async () => {
    await openFirst();
    const still = carried();
    fingers.down([200, 50]);
    fingers.move([190, 150]);
    fingers.move([20, 160]);
    expect(carried()).toBe(still);
    fingers.up([20, 160]);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });

  it("follows a mouse too, but only its main button, and keeps hold of it over a button", async () => {
    // jsdom has no real pointer to capture.
    const capture = vi.spyOn(HTMLElement.prototype, "setPointerCapture").mockReturnValue(undefined);
    await openFirst();
    const mouse = (button: number) => ({ pointerId: 9, pointerType: "mouse", button });
    for (const button of [2, 0]) {
      fireEvent.pointerDown(stage(), { ...mouse(button), clientX: 300, clientY: 100 });
      fireEvent.pointerMove(stage(), { ...mouse(button), clientX: 100, clientY: 100 });
      fireEvent.pointerUp(stage(), { ...mouse(button), clientX: 100, clientY: 100 });
      expect(shown()).toHaveAttribute("src", viewerUrl(button === 0 ? 1 : 0));
    }
    expect(capture).toHaveBeenCalledTimes(1);
  });
});

describe("zooming the photograph", () => {
  it("goes with two fingers, never below 1x or above 4x, and a swipe then drags instead of moving on", async () => {
    await openFirst();
    fingers.pinch(100, 200);
    expect(zoomed()).toContain("scale(2)");
    fingers.pinch(100, 5000);
    expect(zoomed()).toContain("scale(4)");
    const before = zoomed();
    fingers.swipe([250, 100], [150, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    expect(zoomed()).not.toBe(before);
    fingers.pinch(100, 1);
    expect(zoomed()).toContain("scale(1)");
  });

  it("goes towards the fingers: what was between them stays between them", async () => {
    await openFirst();
    // Fingers either side of (150, 100), which is 50 left of the middle and 50 above it.
    fingers.down([100, 100], 1);
    fingers.down([200, 100], 2);
    fingers.move([50, 100], 1);
    fingers.move([250, 100], 2);
    expect(zoomed()).toBe("translate3d(50px, 50px, 0px) scale(2)");
  });

  it("goes with the mouse wheel, about the pointer, and keeps the page itself from zooming", async () => {
    await openFirst();
    const turn = (deltaY: number) => {
      const wheel = new WheelEvent("wheel", { deltaY, clientX: 200, clientY: 150, bubbles: true, cancelable: true });
      fireEvent(stage(), wheel);
      return wheel;
    };
    expect(turn(-300).defaultPrevented).toBe(true);
    expect(zoomed()).toMatch(/scale\(1\.[5-9]/);
    turn(900);
    expect(zoomed()).toContain("scale(1)");
  });

  it("goes with the + and − buttons, which stay reachable at the end of their way", async () => {
    const { user } = await openFirst();
    const [closer, further] = [copy.archive.zoomIn, copy.archive.zoomOut].map((name) => screen.getByRole("button", { name }));
    expect(further).toHaveAttribute("aria-disabled", "true");
    for (let press = 0; press < 4; press += 1) await user.click(closer!);
    expect(zoomed()).toContain("scale(4)");
    expect(closer).toHaveAttribute("aria-disabled", "true");
    expect(closer).toHaveFocus();
    await user.click(further!);
    expect(zoomed()).toContain("scale(3)");
  });

  it("starts the next photograph at 1x", async () => {
    const { user } = await openFirst();
    fingers.pinch(100, 200);
    // The arrow keys move a zoomed photograph, so the button is the way on.
    await user.click(screen.getByRole("button", { name: copy.archive.next }));
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
    expect(zoomed()).toContain("scale(1)");
  });
});

describe("the full-size copy", () => {
  const asked = () => pictures().filter((src) => src?.includes("master"));

  it("is asked for once, and only past 2x, over the copy already there", async () => {
    const { user } = await openFirst();
    fingers.pinch(100, 200);
    expect(asked()).toEqual([]);
    fingers.pinch(100, 120);
    expect(asked()).toEqual([viewerFullSize(0)]);
    const full = photograph().querySelector("img:last-of-type")!;
    expect(full).toHaveClass("opacity-0");
    fireEvent.load(full);
    expect(full).not.toHaveClass("opacity-0");
    fingers.pinch(100, 10);
    expect(photograph().querySelector("img:last-of-type")).toBe(full);
    await user.keyboard("{ArrowRight}");
    expect(asked()).toEqual([]);
  });

  it("is never asked for while the device saves data", async () => {
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    await openFirst();
    fingers.pinch(100, 400);
    expect(zoomed()).toContain("scale(4)");
    expect(asked()).toEqual([]);
  });
});

describe("a double tap", () => {
  async function openWithLike() {
    const onLike = vi.fn();
    await openFirst({ onLike });
    return onLike;
  }

  it("likes the photograph, once, and stays on the same photograph at the same size", async () => {
    const onLike = await openWithLike();
    fingers.tap();
    expect(onLike).not.toHaveBeenCalled();
    fingers.tap([130, 125]);
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    expect(zoomed()).toContain("scale(1)");
    // A third tap is not a second like.
    fingers.tap();
    expect(onLike).toHaveBeenCalledTimes(1);
  });

  it("is never a pinch, a swipe, or two taps far apart", async () => {
    const onLike = await openWithLike();
    fingers.pinch(100, 110);
    fingers.tap([100, 100]);
    fingers.tap([300, 200]);
    fingers.swipe([300, 200], [330, 200]);
    fingers.tap([330, 200]);
    expect(onLike).not.toHaveBeenCalled();
  });

  it("does nothing when the screen hands it no like, as on the family view", async () => {
    await openFirst();
    fingers.tap();
    fingers.tap();
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
  });
});
