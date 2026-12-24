import { act, renderHook } from "@testing-library/react";
import { useImperativeHandle } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNearEnd } from "./use-near-end";

const world = vi.hoisted(() => ({ now: { offline: false, savesData: false, slow: false }, near: [] as (() => void)[], stopped: 0 }));
vi.mock("@/lib/connection", async (original) => ({ ...(await original<typeof import("@/lib/connection")>()), connection: () => world.now }));
vi.mock("@/lib/near-end", () => ({
  watchNearEnd: (_end: Element, onNear: () => void) => {
    world.near.push(onNear);
    return () => (world.stopped += 1);
  },
}));

type Shown = { ready?: boolean; count?: number; onNear: () => void };

// The hook with its ref on a button, as the list's "Load more" has it.
const button = document.createElement("button");
const showing = (first: Shown) =>
  renderHook(
    ({ ready = true, count = 24, onNear }: Shown) => useImperativeHandle(useNearEnd({ ready, count, onNear }), () => button),
    { initialProps: first },
  );

beforeEach(() => {
  world.now = { offline: false, savesData: false, slow: false };
  world.near = [];
  world.stopped = 0;
});
afterEach(() => vi.restoreAllMocks());

describe("the next page, shown before the end of the list is reached", () => {
  it("is asked for when the end comes near", () => {
    const onNear = vi.fn();
    showing({ onNear: onNear });
    expect(onNear).not.toHaveBeenCalled();
    act(() => world.near[0]!());
    expect(onNear).toHaveBeenCalledTimes(1);
  });

  // A page so short that the end is still in sight afterwards never leaves the screen, so nothing would say it came back.
  it("looks again after every page, so few photographs on a tall screen do not leave the list half shown", () => {
    const onNear = vi.fn();
    const { rerender } = showing({ onNear: onNear, count: 24 });
    rerender({ onNear: onNear, count: 48 });
    expect(world.near).toHaveLength(2);
    expect(world.stopped).toBe(1);
  });

  it("does not look again when nothing but the drawing has changed, and calls the newest handler", () => {
    const [before, after] = [vi.fn(), vi.fn()];
    const { rerender } = showing({ onNear: before });
    rerender({ onNear: after });
    expect(world.near).toHaveLength(1);
    act(() => world.near[0]!());
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("is left to the button when the member is offline, saving data or on a slow line, and while there is nothing to ask for", () => {
    for (const reason of ["offline", "savesData", "slow"] as const) {
      world.now = { offline: false, savesData: false, slow: false, [reason]: true };
      showing({ onNear: vi.fn() });
    }
    world.now = { offline: false, savesData: false, slow: false };
    showing({ ready: false, onNear: vi.fn() });
    expect(world.near).toEqual([]);
  });
});
