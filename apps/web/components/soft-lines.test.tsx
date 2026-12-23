import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SoftLines } from "./soft-lines";

describe("SoftLines", () => {
  it("says its words to a screen reader and hides the bars from it", () => {
    const { container } = render(<SoftLines words="Made-up words" />);
    expect(screen.getByRole("status")).toHaveTextContent("Made-up words");
    for (const line of container.querySelectorAll("[data-skeleton-line]")) expect(line.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("moves only for a visitor who has not asked for less movement", () => {
    const { container } = render(<SoftLines words="x" shape="photograph" />);
    for (const line of container.querySelectorAll("[data-skeleton-line]")) {
      expect(line).toHaveClass("motion-safe:animate-pulse");
      expect(line).not.toHaveClass("animate-pulse");
    }
  });
});
