import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { avatar } from "@/lib/avatar";
import { axe } from "@/screen-test/axe";
import { ListMemory } from "@/screen-test/list-memory";
import { AppHeader } from "./app-header";

let pathname = "/archive";
const router = { prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => router }));

const member = { id: "11111111-1111-4111-8111-111111111111", username: "Ravi Patil", passoutYear: 2001 };

function header(unread = 0) {
  return render(<AppHeader member={member} unread={unread} />, { wrapper: ListMemory });
}

describe("AppHeader screen", () => {
  it("keeps the outline of the screen it is opened on, for each tab, the bell and the avatar, and of no other screen", () => {
    for (const path of ["/archive", "/batch/2001", "/me", "/settings", "/notifications", "/review", "/batch/1998", "/photo/1", "/settings/profile"]) {
      pathname = path;
      header().unmount();
    }
    expect(router.prefetch.mock.calls.map(([href]) => href)).toEqual(["/archive", "/batch/2001", "/me", "/settings", "/notifications"]);
  });

  it("links the brand home, from the content file", () => {
    header();
    expect(screen.getByRole("link", { name: copy.brand })).toHaveAttribute("href", "/");
  });

  it("names the bell with the unread count from the content file, and links it to the notices", () => {
    header(3);
    const bell = screen.getByRole("link", { name: copy.nav.bell(3) });
    expect(copy.nav.bell(3)).toBe("Notifications, 3 unread");
    expect(bell).toHaveAttribute("href", "/notifications");
    expect(within(bell).getByText(copy.nav.badge(3))).toHaveAttribute("aria-hidden", "true");
  });

  it("shows no count when nothing is unread, and caps a large count, on the badge and in the name alike", () => {
    const { unmount } = header(0);
    const quiet = screen.getByRole("link", { name: copy.nav.bell(0) });
    expect(copy.nav.bell(0)).toBe("Notifications");
    expect(quiet.querySelector("[data-badge]")).toBeNull();
    unmount();
    header(250);
    const busy = screen.getByRole("link", { name: copy.nav.bell(250) });
    expect(within(busy).getByText(copy.nav.badge(250))).toBeInTheDocument();
    expect(copy.nav.badge(250)).toBe("99+");
    // The name holds what is drawn, so somebody who works the page by voice can say what they see.
    expect(copy.nav.bell(250)).toBe("Notifications, 99+ unread");
  });

  // Somebody who steers by voice says what they see, so the letters drawn must be part of the link's name.
  it("names the avatar from the content file with the initials it shows, and links it to Settings", () => {
    header();
    expect(copy.nav.avatar("RP")).toBe("Settings and profile, RP");
    const link = screen.getByRole("link", { name: copy.nav.avatar("RP") });
    expect(link).toHaveAttribute("href", "/settings");
    const initials = within(link).getByText("RP");
    expect(initials).toHaveAttribute("aria-hidden", "true");
    expect(initials.closest("[data-avatar]")).toHaveClass(`bg-${avatar(member).tone}`, "text-text");
    expect(link.querySelector("img")).toBeNull();
  });

  // The avatar is the one way into Settings, so it says so while any of its pages is open, to the eye and to a screen reader.
  it("lights the avatar on every Settings page, with no tab lit, and on no other page", () => {
    for (const [path, lit] of [["/settings", true], ["/settings/account", true], ["/archive", false], ["/me", false], ["/settingsx", false]] as const) {
      pathname = path;
      const { container, unmount } = header();
      const link = screen.getByRole("link", { name: copy.nav.avatar("RP") });
      expect(link.getAttribute("aria-current"), path).toBe(lit ? "page" : null);
      expect(container.querySelector("[data-avatar]")!.classList.contains("ring-action"), path).toBe(lit);
      if (lit) expect(container.querySelectorAll("[aria-current]"), path).toHaveLength(1);
      unmount();
    }
  });

  it("puts the three tabs in the header on a wide screen only, from the same list as the phone's bar", () => {
    pathname = "/me";
    header();
    const nav = screen.getByRole("navigation", { name: copy.nav.tabsLabel });
    expect(nav).toHaveClass("max-md:hidden");
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([copy.nav.feed, copy.nav.batch, copy.nav.me]);
    expect(within(nav).getByRole("link", { name: copy.nav.me })).toHaveAttribute("aria-current", "page");
  });

  it("gives the bell, the avatar and each tab room for a finger, and pads the header clear of the notch", () => {
    const { container } = header(2);
    for (const link of screen.getAllByRole("link")) expect(link).toHaveClass("touch-target");
    expect(container.querySelector("header")).toHaveClass("pt-[env(safe-area-inset-top)]");
  });

  it("passes the accessibility check", async () => {
    pathname = "/archive";
    const { container } = header(3);
    expect(await axe(container)).toHaveNoViolations();
  });
});
