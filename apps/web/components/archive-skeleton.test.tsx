import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { GRID_COLUMNS, GRID_GAP } from "@/lib/square-grid";
import { axe } from "@/screen-test/axe";
import { ArchiveSkeleton } from "./archive-skeleton";

function reduceMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("ArchiveSkeleton screen", () => {
  it("tells a screen reader the photographs are loading, in the words from the content file", () => {
    render(<ArchiveSkeleton />);
    expect(screen.getByRole("status")).toHaveTextContent(copy.archive.loading);
  });

  it("holds places for the photographs with soft boxes, which a screen reader skips", () => {
    const { container } = render(<ArchiveSkeleton count={4} />);
    const boxes = container.querySelectorAll("[data-skeleton-tile]");
    expect(boxes).toHaveLength(4);
    for (const box of boxes) {
      expect(box).toHaveClass("bg-surface-sunken", "aspect-square");
      expect(box.closest("[aria-hidden='true']")).not.toBeNull();
    }
  });

  it("looks like the square grid it stands in for: the phone's columns and the grid's own thin gap, edge to edge", () => {
    const { container } = render(<ArchiveSkeleton count={3} />);
    const grid = container.querySelector("[data-skeleton-tile]")?.parentElement;
    expect(grid).toHaveStyle({ gridTemplateColumns: `repeat(${GRID_COLUMNS[0]!.columns}, minmax(0, 1fr))`, gap: `${GRID_GAP}px` });
    expect(grid).toHaveClass("bleed-x");
  });

  it("is styled with the design tokens, not the old palette names", () => {
    const { container } = render(<ArchiveSkeleton />);
    expect(container.innerHTML).not.toMatch(/cream-|maroon-|ink-\d/);
  });

  it("pulses gently, and holds still when the visitor has asked for reduced motion", () => {
    reduceMotion(false);
    const moving = render(<ArchiveSkeleton count={2} />);
    expect(moving.container.querySelectorAll(".animate-pulse")).toHaveLength(2);
    moving.unmount();
    reduceMotion(true);
    const still = render(<ArchiveSkeleton count={2} />);
    expect(still.container.querySelectorAll(".animate-pulse")).toHaveLength(0);
  });

  it("has no accessibility violations", async () => {
    reduceMotion(false);
    const { container } = render(<ArchiveSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
