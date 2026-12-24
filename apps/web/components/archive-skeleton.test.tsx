import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ArchiveSkeleton } from "./archive-skeleton";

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

  it("is set on the very grid it stands in for, edge to edge, so the photographs land where the soft boxes were", () => {
    const { container } = render(<ArchiveSkeleton count={3} />);
    const grid = container.querySelector("[data-skeleton-tile]")?.parentElement;
    expect(grid).toHaveClass("photo-grid");
    expect(grid?.parentElement).toHaveClass("photo-grid-room", "bleed-x");
  });

  it("is styled with the design tokens, not the old palette names", () => {
    const { container } = render(<ArchiveSkeleton />);
    expect(container.innerHTML).not.toMatch(/cream-|maroon-|\bink-\d/);
  });

  it("moves only for a visitor who has not asked for less movement", () => {
    const { container } = render(<ArchiveSkeleton count={2} />);
    for (const box of container.querySelectorAll("[data-skeleton-tile]")) {
      expect(box).toHaveClass("motion-safe:animate-pulse");
      expect(box).not.toHaveClass("animate-pulse");
    }
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ArchiveSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
