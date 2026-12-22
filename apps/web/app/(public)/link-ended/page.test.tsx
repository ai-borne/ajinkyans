import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import LinkEndedPage, { metadata } from "./page";

describe("the page an old link lands on", () => {
  it("says the link no longer works and what to do, in the content file's words", () => {
    render(<LinkEndedPage />);
    expect(screen.getByRole("heading", { level: 1, name: copy.retired.title })).toBeInTheDocument();
    expect(screen.getByText(copy.retired.body)).toBeInTheDocument();
  });

  it("offers the way home as a touch-sized link, and nothing from the archive", () => {
    render(<LinkEndedPage />);
    const home = screen.getByRole("link", { name: copy.retired.home });
    expect(home).toHaveAttribute("href", "/");
    expect(home.className).toContain("min-h-touch");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("is not indexed", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("passes the accessibility check", async () => {
    const { container } = render(<LinkEndedPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
