import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SoftLines } from "./soft-lines";

function reduceMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}

afterEach(() => vi.unstubAllGlobals());

describe("SoftLines", () => {
  it("says its words to a screen reader and hides the bars from it", () => {
    const { container } = render(<SoftLines words="Made-up words" />);
    expect(screen.getByRole("status")).toHaveTextContent("Made-up words");
    for (const line of container.querySelectorAll("[data-skeleton-line]")) expect(line.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("holds still for a visitor who has asked for less movement", () => {
    reduceMotion(false);
    const moving = render(<SoftLines words="x" />);
    expect(moving.container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
    moving.unmount();
    reduceMotion(true);
    expect(render(<SoftLines words="x" />).container.querySelectorAll(".animate-pulse")).toHaveLength(0);
  });
});
