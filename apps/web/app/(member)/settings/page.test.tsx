import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import SettingsPage from "./page";

// The real page, with only the signed-in viewer made up, and the two forms it holds (tested on their own) stood in for.
let role = "alumnus";
let vouchingEnabled = false;
let captainReview = false;

vi.mock("@/lib/viewer", () => ({
  requireVouched: async () => ({ profile: { role, school_number: "1204" }, vouchingEnabled, captainReview }),
}));
vi.mock("@/components/profile-form", () => ({ ProfileForm: () => <p>profile form</p> }));
vi.mock("@/components/theme-picker", () => ({ ThemePicker: () => <p>theme picker</p> }));
vi.mock("@/components/replace-family-link", () => ({ ReplaceFamilyLink: () => <p>replace family link</p> }));

beforeEach(() => {
  role = "alumnus";
  vouchingEnabled = false;
  captainReview = false;
});

async function open() {
  return render(await SettingsPage());
}

describe("Settings page", () => {
  it("is titled from the content file and holds the profile form, the theme picker and Sign out, in that order", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([copy.settings.profile, copy.settings.appearance, copy.settings.account]);
    expect(screen.getByText("profile form")).toBeInTheDocument();
    expect(screen.getByText("theme picker")).toBeInTheDocument();
    expect(screen.getByText(copy.profile.locked("1204"))).toBeInTheDocument();
    const signOut = screen.getByRole("button", { name: copy.signOut });
    expect(signOut.closest("form")).toHaveAttribute("action", "/auth/sign-out");
    expect(signOut.closest("form")).toHaveAttribute("method", "post");
  });

  it("links an admin to Review and Captains, and a member to neither", async () => {
    const view = await open();
    expect(screen.queryByRole("link", { name: copy.nav.review })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: copy.nav.captains })).not.toBeInTheDocument();
    view.unmount();
    role = "admin";
    await open();
    expect(screen.getByRole("link", { name: copy.nav.review })).toHaveAttribute("href", "/review");
    expect(screen.getByRole("link", { name: copy.nav.captains })).toHaveAttribute("href", "/admin");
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
    expect(headings).toEqual([copy.settings.profile, copy.settings.appearance, copy.settings.admin, copy.settings.account]);
  });

  it("links to the Directory only while vouching is on", async () => {
    vouchingEnabled = true;
    await open();
    const places = screen.getByRole("navigation", { name: copy.settings.places });
    expect(within(places).getByRole("link", { name: copy.nav.directory })).toHaveAttribute("href", "/directory");
  });

  it("passes the accessibility check", async () => {
    role = "admin";
    vouchingEnabled = true;
    const { container } = await open();
    expect(await axe(container)).toHaveNoViolations();
  });
});
