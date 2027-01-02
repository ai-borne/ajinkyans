import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { settingsSections } from "@/lib/settings-sections";
import { axe } from "@/screen-test/axe";
import { SettingsShell } from "./settings-shell";

let pathname = "/settings";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ prefetch: vi.fn() }) }));

const rows = (role: string) => settingsSections({ profile: { role }, vouchingEnabled: true }).map(({ id, title, href }) => ({ id, title, href }));
const shell = (list: ReturnType<typeof rows> | null) => (
  <SettingsShell rows={list}>
    <p>the page</p>
  </SettingsShell>
);
const list = () => screen.getByRole("navigation", { name: copy.settings.list });
const pane = () => screen.getByText("the page").closest("[data-settings-pane]")!;

beforeEach(() => {
  pathname = "/settings";
});

describe("SettingsShell", () => {
  it("lists every section with its own address, in order, under the page's one title", () => {
    render(shell(rows("admin")));
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toBeInTheDocument();
    expect(within(list()).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      [copy.settings.profile, "/settings/profile"],
      [copy.settings.appearance, "/settings/appearance"],
      [copy.settings.emails.title, "/settings/emails"],
      [copy.settings.devicePhotos.title, "/settings/device-photos"],
      [copy.block.listTitle, "/settings/blocked"],
      [copy.shared.linksTitle, "/settings/family-links"],
      [copy.nav.directory, "/directory"],
      [copy.nav.review, "/review"],
      [copy.settings.help, "/settings/help"],
      [copy.settings.account, "/settings/account"],
    ]);
    for (const link of within(list()).getAllByRole("link")) expect(link).toHaveClass("touch-target");
  });

  it("shows a phone the list alone at /settings, and the open page alone at a section's address; a wider screen has both", () => {
    const { rerender } = render(shell(rows("alumnus")));
    expect(list().closest("[data-settings-list]")).not.toHaveClass("max-md:hidden");
    expect(pane().className).toContain("hidden");
    pathname = "/settings/appearance";
    rerender(shell(rows("alumnus")));
    expect(list().closest("[data-settings-list]")).toHaveClass("max-md:hidden");
    expect(pane().className).not.toContain("hidden");
    // The section's own title is the page's title now, so the list's is no heading at all.
    expect(screen.queryByRole("heading", { name: copy.nav.settings })).not.toBeInTheDocument();
    expect(screen.getByText(copy.nav.settings)).toBeInTheDocument();
  });

  it("marks the open section, and only that one", () => {
    pathname = "/settings/blocked";
    render(shell(rows("admin")));
    expect(within(list()).getAllByRole("link").filter((link) => link.hasAttribute("aria-current")).map((link) => link.textContent)).toEqual([copy.block.listTitle]);
  });

  it("keeps the list on screen while an outline, which has none, takes the page's place", () => {
    const { rerender } = render(shell(rows("admin")));
    pathname = "/settings/help";
    rerender(shell(null));
    expect(within(list()).getAllByRole("link")).toHaveLength(10);
    expect(within(list()).getByRole("link", { name: copy.settings.help })).toHaveAttribute("aria-current", "page");
  });

  it("shows only the title and the outline when it has never had a list", () => {
    render(shell(null));
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(pane().className).not.toContain("hidden");
  });

  it("passes the accessibility check", async () => {
    const { container } = render(shell(rows("admin")));
    expect(await axe(container)).toHaveNoViolations();
  });
});
