import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { PUBLIC_PATHS } from "@/lib/public-paths";
import { axe } from "@/screen-test/axe";
import SettingsPage from "./page";

// The real page, with only the signed-in viewer made up, and the two forms it holds (tested on their own) stood in for.
let role = "alumnus";
let vouchingEnabled = false;

vi.mock("@/lib/viewer", () => ({
  requireVouched: async () => ({ profile: { role, school_number: "1204" }, vouchingEnabled }),
}));
vi.mock("@/components/profile-form", () => ({ ProfileForm: () => <p>profile form</p> }));
vi.mock("@/components/theme-picker", () => ({ ThemePicker: () => <p>theme picker</p> }));
vi.mock("@/components/replace-family-link", () => ({ ReplaceFamilyLink: () => <p>replace family link</p> }));
vi.mock("@/components/blocked-list", () => ({ BlockedList: () => <p>blocked list</p> }));

beforeEach(() => {
  role = "alumnus";
  vouchingEnabled = false;
});

async function open() {
  return render(await SettingsPage());
}

describe("Settings page", () => {
  it("is titled from the content file and holds the profile form, the theme picker, the blocked list, the rules and Sign out, in that order", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([copy.settings.profile, copy.settings.appearance, copy.block.listTitle, copy.settings.help, copy.settings.account]);
    const blocked = screen.getByRole("heading", { level: 2, name: copy.block.listTitle }).closest("section")!;
    expect(within(blocked).getByText("blocked list")).toBeInTheDocument();
    expect(screen.getByText("profile form")).toBeInTheDocument();
    expect(screen.getByText("theme picker")).toBeInTheDocument();
    expect(screen.getByText(copy.profile.locked("1204"))).toBeInTheDocument();
    const signOut = screen.getByRole("button", { name: copy.signOut });
    expect(signOut.closest("form")).toHaveAttribute("action", "/auth/sign-out");
    expect(signOut.closest("form")).toHaveAttribute("method", "post");
  });

  it("links an admin to Review, and a member to no page their role opens, with no link to /admin for anyone", async () => {
    const view = await open();
    expect(screen.queryByRole("link", { name: copy.nav.review })).not.toBeInTheDocument();
    view.unmount();
    role = "admin";
    const admin = await open();
    expect(screen.getByRole("link", { name: copy.nav.review })).toHaveAttribute("href", "/review");
    expect(admin.container.querySelector('a[href="/admin"]')).toBeNull();
  });

  it("gives an admin the Admin section, where the family link is replaced, and a member no such section", async () => {
    const view = await open();
    expect(screen.queryByRole("heading", { level: 2, name: copy.settings.admin })).not.toBeInTheDocument();
    expect(screen.queryByText("replace family link")).not.toBeInTheDocument();
    view.unmount();
    role = "admin";
    await open();
    const section = screen.getByRole("heading", { level: 2, name: copy.settings.admin }).closest("section")!;
    expect(within(section).getByText("replace family link")).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([
      copy.settings.profile,
      copy.settings.appearance,
      copy.block.listTitle,
      copy.settings.admin,
      copy.settings.help,
      copy.settings.account,
    ]);
  });

  it("links to the Directory only while vouching is on", async () => {
    vouchingEnabled = true;
    await open();
    const places = screen.getByRole("navigation", { name: copy.settings.places });
    expect(within(places).getByRole("link", { name: copy.nav.directory })).toHaveAttribute("href", "/directory");
  });

  it("links every member to the rules and privacy pages, and offers the one contact address as a mailto: link", async () => {
    await open();
    const section = screen.getByRole("heading", { level: 2, name: copy.settings.help }).closest("section")!;
    expect(within(section).getByRole("link", { name: copy.rules.title })).toHaveAttribute("href", PUBLIC_PATHS.rules);
    expect(within(section).getByRole("link", { name: copy.privacy.title })).toHaveAttribute("href", PUBLIC_PATHS.privacy);
    expect(within(section).getByText(copy.settings.contact, { exact: false })).toBeInTheDocument();
    expect(within(section).getByRole("link", { name: CONTACT_EMAIL })).toHaveAttribute("href", contactHref);
  });

  it("passes the accessibility check", async () => {
    role = "admin";
    vouchingEnabled = true;
    const { container } = await open();
    expect(await axe(container)).toHaveNoViolations();
  });
});
