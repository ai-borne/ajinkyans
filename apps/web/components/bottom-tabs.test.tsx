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

const four = [copy.nav.feed, copy.nav.batch, copy.nav.me, copy.nav.settings];

function tabs(props: Partial<React.ComponentProps<typeof BottomTabs>> = {}) {
  return render(<BottomTabs member passoutYear={2001} {...props} />);
}

describe("BottomTabs screen", () => {
  it("shows Feed, Batch, Me and Settings as links, in that order, with the words from the content file", () => {
    pathname = "/archive";
    tabs();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      [copy.nav.feed, "/archive"],
      [copy.nav.batch, "/batch/2001"],
      [copy.nav.me, "/me"],
      [copy.nav.settings, "/settings"],
    ]);
  });

  it("draws an icon for each tab that screen readers skip, so each is named once", () => {
    pathname = "/archive";
    tabs();
    for (const link of screen.getAllByRole("link")) {
      expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("marks the current tab for screen readers, and only that one", () => {
    pathname = "/settings";
    tabs();
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([copy.nav.settings]);
    expect(screen.getByRole("link", { name: copy.nav.feed })).not.toHaveAttribute("aria-current");
  });

  it("marks Batch on another batch's page too", () => {
    pathname = "/batch/1998";
    tabs();
    expect(screen.getByRole("link", { name: copy.nav.batch })).toHaveAttribute("aria-current", "page");
  });

  it("marks no tab on a page that is not one of the four", () => {
    pathname = "/photo/7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
    tabs();
    expect(screen.getAllByRole("link").some((link) => link.hasAttribute("aria-current"))).toBe(false);
  });

  it("gives every tab a touch target of at least 44px, in height and in width", () => {
    pathname = "/archive";
    tabs();
    const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));
    for (const name of ["--spacing-tabs", "--spacing-touch"]) {
      const size = tokens[name] ?? "";
      expect(size).toMatch(/rem$/);
      expect(parseFloat(size) * 16).toBeGreaterThanOrEqual(44);
    }
    for (const link of screen.getAllByRole("link")) {
      expect(link).toHaveClass("min-h-tabs", "min-w-touch", "flex-1");
    }
  });

  it("reaches each tab with the keyboard, in order, and shows the focus ring", async () => {
    pathname = "/archive";
    const user = userEvent.setup();
    tabs();
    for (const name of four) {
      await user.tab();
      expect(screen.getByRole("link", { name })).toHaveFocus();
    }
    expect(screen.getByRole("link", { name: copy.nav.settings })).toHaveClass("focus-visible:ring-2", "focus-visible:ring-focus");
  });

  it("is only for phones, fixed to the bottom edge, above the page, and pads itself for the home indicator", () => {
    tabs();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    expect(nav).toHaveClass("md:hidden", "fixed", "inset-x-0", "bottom-0", "pb-[env(safe-area-inset-bottom)]");
  });

  it("draws nothing for anyone who is not a member", () => {
    const { container } = tabs({ member: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("leaves Batch out when the member's pass-out year is not a valid batch", () => {
    tabs({ passoutYear: null });
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([copy.nav.feed, copy.nav.me, copy.nav.settings]);
  });

  it("has no accessibility violations", async () => {
    pathname = "/archive";
    const { container } = tabs();
    expect(await axe(container)).toHaveNoViolations();
  });
});
