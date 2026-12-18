import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { parseTokens } from "@/lib/css-tokens";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { BottomTabs } from "./bottom-tabs";

let pathname = "/archive";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

function tabs(props: Partial<React.ComponentProps<typeof BottomTabs>> = {}) {
  return render(<BottomTabs member passoutYear={2001} {...props} />);
}

describe("BottomTabs screen", () => {
  it("shows Archive, Add, Batch and Me as links, in that order, with the words from the content file", () => {
    pathname = "/archive";
    tabs();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      [copy.nav.archive, "/archive"],
      [copy.nav.add, "/upload"],
      [copy.nav.batch, "/batch/2001"],
      [copy.nav.me, "/me"],
    ]);
  });

  it("marks the current tab for screen readers, and only that one", () => {
    pathname = "/upload";
    tabs();
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([copy.nav.add]);
    expect(screen.getByRole("link", { name: copy.nav.archive })).not.toHaveAttribute("aria-current");
  });

  it("marks no tab on a page that is not one of the four", () => {
    pathname = "/photo/7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
    tabs();
    expect(screen.getAllByRole("link").some((link) => link.hasAttribute("aria-current"))).toBe(false);
  });

  it("gives every tab a touch target of at least 44px, in height and in width", () => {
    pathname = "/archive";
    tabs();
    const css = readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8");
    const height = parseTokens(css)["--spacing-tabs"] ?? "";
    expect(height).toMatch(/rem$/);
    expect(parseFloat(height) * 16).toBeGreaterThanOrEqual(44);
    for (const link of screen.getAllByRole("link")) {
      expect(link).toHaveClass("min-h-tabs", "min-w-11", "flex-1");
    }
  });

  it("reaches each tab with the keyboard, in order, and shows the focus ring", async () => {
    pathname = "/archive";
    const user = userEvent.setup();
    tabs();
    for (const name of [copy.nav.archive, copy.nav.add, copy.nav.batch, copy.nav.me]) {
      await user.tab();
      expect(screen.getByRole("link", { name })).toHaveFocus();
    }
    expect(screen.getByRole("link", { name: copy.nav.me })).toHaveClass("focus-visible:ring-2", "focus-visible:ring-focus");
  });

  it("is only for phones, fixed to the bottom edge, and above the page", () => {
    tabs();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    expect(nav).toHaveClass("md:hidden", "fixed", "inset-x-0", "bottom-0");
  });

  it("draws nothing for anyone who is not a member", () => {
    const { container } = tabs({ member: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("leaves Batch out when the member's pass-out year is not a valid batch", () => {
    tabs({ passoutYear: null });
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([copy.nav.archive, copy.nav.add, copy.nav.me]);
  });

  it("has no accessibility violations", async () => {
    pathname = "/archive";
    const { container } = tabs();
    expect(await axe(container)).toHaveNoViolations();
  });
});
