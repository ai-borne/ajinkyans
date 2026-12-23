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
  requireVouched: async () => ({ profile: { id: "member-1", role, school_number: "1204" }, vouchingEnabled }),
}));
vi.mock("@/components/profile-form", () => ({ ProfileForm: () => <p>profile form</p> }));
vi.mock("@/components/theme-picker", () => ({ ThemePicker: () => <p>theme picker</p> }));
vi.mock("@/components/device-photos-setting", () => ({ DevicePhotosSetting: ({ memberId }: { memberId: string }) => <p>{`device photos ${memberId}`}</p> }));
vi.mock("@/components/share-links-list", () => ({ ShareLinksList: () => <p>family links list</p> }));
vi.mock("@/components/blocked-list", () => ({ BlockedList: () => <p>blocked list</p> }));
vi.mock("@/components/delete-account", () => ({
  DeleteAccount: ({ schoolNumber, siteKey }: { schoolNumber: string; siteKey: string }) => <p>{`delete account ${schoolNumber} ${siteKey}`}</p>,
}));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ TURNSTILE_SITE_KEY: "site-key" }) }));

beforeEach(() => {
  role = "alumnus";
  vouchingEnabled = false;
});

async function open() {
  return render(await SettingsPage());
}

describe("Settings page", () => {
  it("is titled from the content file and holds the profile form, the theme picker, the photographs on this device, the blocked list, the family links, the rules and Sign out, in that order", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([copy.settings.profile, copy.settings.appearance, copy.settings.devicePhotos.title, copy.block.listTitle, copy.shared.linksTitle, copy.settings.help, copy.settings.account]);
    const links = screen.getByRole("heading", { level: 2, name: copy.shared.linksTitle }).closest("section")!;
    expect(within(links).getByText("family links list")).toBeInTheDocument();
    const blocked = screen.getByRole("heading", { level: 2, name: copy.block.listTitle }).closest("section")!;
    expect(within(blocked).getByText("blocked list")).toBeInTheDocument();
    expect(screen.getByText("profile form")).toBeInTheDocument();
    expect(screen.getByText("theme picker")).toBeInTheDocument();
    const onDevice = screen.getByRole("heading", { level: 2, name: copy.settings.devicePhotos.title }).closest("section")!;
    expect(within(onDevice).getByText("device photos member-1")).toBeInTheDocument();
    expect(screen.getByText(copy.profile.locked("1204"))).toBeInTheDocument();
    const signOut = screen.getByRole("button", { name: copy.signOut });
    expect(signOut.closest("form")).toHaveAttribute("action", "/auth/sign-out");
    expect(signOut.closest("form")).toHaveAttribute("method", "post");
  });

  it("offers Delete my account in the Account section, after Sign out, with the member's own number and the Turnstile key", async () => {
    await open();
    const account = screen.getByRole("heading", { level: 2, name: copy.settings.account }).closest("section")!;
    const signOut = within(account).getByRole("button", { name: copy.signOut });
    const deletion = within(account).getByText("delete account 1204 site-key");
    expect(signOut.compareDocumentPosition(deletion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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

  it("gives nobody an Admin section: the old family link can no longer be replaced", async () => {
    role = "admin";
    await open();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([copy.settings.profile, copy.settings.appearance, copy.settings.devicePhotos.title, copy.block.listTitle, copy.shared.linksTitle, copy.settings.help, copy.settings.account]);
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
