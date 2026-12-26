import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { parseTokens, pixels, resolveToken } from "@/lib/css-tokens";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ListMemory } from "@/screen-test/list-memory";
import { BottomTabs } from "./bottom-tabs";

let pathname = "/archive";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const all = [copy.nav.feed, copy.nav.batch, copy.nav.me];

function tabs(props: Partial<React.ComponentProps<typeof BottomTabs>> = {}) {
  return render(<BottomTabs memberId="11111111-1111-4111-8111-111111111111" passoutYear={2001} {...props} />, { wrapper: ListMemory });
}

describe("BottomTabs screen", () => {
  it("shows Feed, Batch and Me as links, in that order, with the words from the content file", () => {
    pathname = "/archive";
    tabs();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      [copy.nav.feed, "/archive"],
      [copy.nav.batch, "/batch/2001"],
      [copy.nav.me, "/me"],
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
    pathname = "/me";
    tabs();
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([copy.nav.me]);
    expect(screen.getByRole("link", { name: copy.nav.feed })).not.toHaveAttribute("aria-current");
  });

  it("marks Batch on another batch's page too", () => {
    pathname = "/batch/1998";
    tabs();
    expect(screen.getByRole("link", { name: copy.nav.batch })).toHaveAttribute("aria-current", "page");
  });

  it("marks no tab on a page that is not one of the three, Settings among them", () => {
    for (const elsewhere of ["/photo/7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01", "/settings", "/settings/profile"]) {
      pathname = elsewhere;
      const { unmount } = tabs();
      expect(screen.getAllByRole("link").some((link) => link.hasAttribute("aria-current")), elsewhere).toBe(false);
      unmount();
    }
  });

  it("gives every tab room for a finger, in height and in width", () => {
    pathname = "/archive";
    tabs();
    const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));
    expect(pixels(resolveToken(tokens, "--spacing-tabs"))).toBeGreaterThanOrEqual(pixels(resolveToken(tokens, "--spacing-touch")));
    for (const link of screen.getAllByRole("link")) {
      expect(link).toHaveClass("min-h-tabs", "min-w-touch", "flex-1");
    }
  });

  it("reaches each tab with the keyboard, in order, and shows the focus ring", async () => {
    pathname = "/archive";
    const user = userEvent.setup();
    tabs();
    for (const name of all) {
      await user.tab();
      expect(screen.getByRole("link", { name })).toHaveFocus();
    }
    expect(screen.getByRole("link", { name: copy.nav.me })).toHaveClass("focus-visible:ring-2", "focus-visible:ring-focus");
  });

  it("is only for phones, fixed to the bottom edge, above the page, and pads itself for the home indicator", () => {
    tabs();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    expect(nav).toHaveClass("md:hidden", "fixed", "inset-x-0", "bottom-0", "pb-[env(safe-area-inset-bottom)]");
  });

  it("draws nothing for anyone who is not a member", () => {
    const { container } = tabs({ memberId: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("leaves Batch out when the member's pass-out year is not a valid batch", () => {
    tabs({ passoutYear: null });
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([copy.nav.feed, copy.nav.me]);
  });

  it("has no accessibility violations", async () => {
    pathname = "/archive";
    const { container } = tabs();
    expect(await axe(container)).toHaveNoViolations();
  });
});
