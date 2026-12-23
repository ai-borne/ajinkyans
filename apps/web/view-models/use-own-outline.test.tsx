import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useOwnOutline } from "./use-own-outline";

let pathname = "/archive";
const prefetch = vi.fn<(href: string, options: { onInvalidate: () => void }) => void>();
const router = { prefetch };
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => router }));

const PLACES = ["/archive", "/me"];
const asked = () => prefetch.mock.calls.map(([href]) => href);
/** What the app does when it throws its outlines away: after a save, or when they are old. */
const throwAway = () => prefetch.mock.lastCall![1].onInvalidate();

function open(path: string) {
  pathname = path;
  const hook = renderHook(() => useOwnOutline(PLACES));
  return {
    ...hook,
    goTo(next: string) {
      pathname = next;
      hook.rerender();
    },
  };
}

beforeEach(() => prefetch.mockClear());

describe("useOwnOutline", () => {
  it("asks for the outline of the screen the app was opened on, which its own link never does", () => {
    open("/archive");
    expect(asked()).toEqual(["/archive"]);
  });

  it("asks for nothing more while the member moves about, because the links have already asked for the rest", () => {
    const { goTo } = open("/archive");
    for (const next of ["/me", "/archive", "/photo/1", "/me"]) goTo(next);
    expect(asked()).toEqual(["/archive"]);
  });

  it("never asks for an address outside the frame's own places, such as one with a token in it", () => {
    const { goTo } = open("/shared/a-token");
    expect(asked()).toEqual([]);
    goTo("/me");
    expect(asked()).toEqual(["/me"]);
  });

  it("asks again when the member leaves a screen whose outline was thrown away, and only then, so a page left open is quiet", () => {
    const { goTo, rerender } = open("/me");
    throwAway();
    rerender();
    expect(asked()).toEqual(["/me"]);
    goTo("/archive");
    expect(asked()).toEqual(["/me", "/me"]);
  });

  it("asks on arrival when the outlines were thrown away on the way there", () => {
    const { goTo } = open("/me");
    goTo("/photo/1");
    throwAway();
    goTo("/archive");
    expect(asked()).toEqual(["/me", "/archive"]);
  });
});
