import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLaidOut } from "./use-laid-out";

/** What each drawing of the list was told, in order: whether what stands after the list may go. */
function watch(count: number) {
  const says: boolean[] = [];
  const { rerender } = renderHook(({ count }) => says.push(useLaidOut(count).laidOut), { initialProps: { count } });
  return { says, show: (count: number) => rerender({ count }) };
}

describe("the end of a list while more photographs are put in", () => {
  it("stays until they have their place, and may go before the member sees the screen", () => {
    const { says, show } = watch(24);
    expect(says).toEqual([true]);
    show(30);
    expect(says.slice(1)).toEqual([false, true]);
  });

  it("does not wait when photographs are taken out", () => {
    const { says, show } = watch(24);
    show(23);
    expect(says).not.toContain(false);
  });
});
