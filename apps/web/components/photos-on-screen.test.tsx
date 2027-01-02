import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { photosOnScreen } from "@/lib/photos-on-screen";

afterEach(() => vi.restoreAllMocks());

it("names the photographs that the member has in sight, a part of one too, and none above, below or beside the screen", () => {
  const [width, height] = [window.innerWidth, window.innerHeight];
  const places: Record<string, [x: number, y: number]> = { above: [0, -100], top: [0, -99], middle: [50, 200], bottom: [0, height - 1], below: [0, height], beside: [width, 200], left: [-100, 200] };
  render(<>{Object.keys(places).map((id) => <button key={id} type="button" data-photo-id={id} />)}<button type="button" /></>);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return new DOMRect(...(places[this.dataset.photoId ?? ""] ?? [0, 0]), 100, 100);
  });
  expect(photosOnScreen()).toEqual(["top", "middle", "bottom"]);
});
