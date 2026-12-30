import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy, DISCLAIMER } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { PUBLIC_PATHS } from "@/lib/public-paths";
import { axe } from "@/screen-test/axe";
import SectionLayout from "./[section]/layout";
import SectionPage, { generateMetadata } from "./[section]/page";
import SettingsLayout from "./layout";
import SettingsPage, { metadata } from "./(list)/page";

// The real layouts and pages, put together as the framework does, with only the signed-in viewer made up, and the parts that ask
// the server for something (tested on their own) stood in for.
const { asked, requireVouched } = vi.hoisted(() => ({ asked: { onlyForOutline: false }, requireVouched: vi.fn() }));
let pathname = "/settings";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ prefetch: vi.fn() }),
  notFound: () => {
    throw new Error("not-found");
  },
}));
vi.mock("@/lib/placeholder-request-server", () => ({ isPlaceholderRequest: async () => asked.onlyForOutline }));
vi.mock("@/lib/viewer", () => ({ requireVouched }));
vi.mock("@/components/profile-edit-form", () => ({ ProfileEditForm: ({ profile }: { profile: { id: string } }) => <p>{`profile form ${profile.id}`}</p> }));
vi.mock("@/components/theme-picker", () => ({ ThemePicker: () => <p>theme picker</p> }));
vi.mock("@/components/emails-setting", () => ({ EmailsSetting: () => <p>emails switch</p> }));
vi.mock("@/components/device-photos-setting", () => ({ DevicePhotosSetting: ({ memberId }: { memberId: string }) => <p>{`device photos ${memberId}`}</p> }));
vi.mock("@/components/share-links-list", () => ({ ShareLinksList: () => <p>family links list</p> }));
vi.mock("@/components/blocked-list", () => ({ BlockedList: () => <p>blocked list</p> }));
vi.mock("@/components/delete-account", () => ({
  DeleteAccount: ({ schoolNumber, siteKey }: { schoolNumber: string; siteKey: string }) => <p>{`delete account ${schoolNumber} ${siteKey}`}</p>,
}));
vi.mock("@/components/connect-sign-ins", () => ({ ConnectSignIns: ({ signIns }: { signIns: string[] }) => <p>{`signs in with ${signIns.join()}`}</p> }));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ TURNSTILE_SITE_KEY: "site-key" }) }));

const signedInAs = (role: string, vouchingEnabled = false) =>
  requireVouched.mockResolvedValue({ profile: { id: "member-1", role, school_number: "1204" }, vouchingEnabled, signIns: ["google"] });
const params = (section: string) => ({ params: Promise.resolve({ section }) });

beforeEach(() => {
  asked.onlyForOutline = false;
  pathname = "/settings";
  signedInAs("alumnus");
});

const inSettings = async (children: ReactNode) => render(await SettingsLayout({ children }));
const openList = async () => inSettings(await SettingsPage());
async function open(section: string) {
  pathname = `/settings/${section}`;
  return inSettings(await SectionLayout({ children: await SectionPage(params(section)), ...params(section) }));
}

const SECTIONS: [section: string, title: string, holds: string[]][] = [
  ["profile", copy.settings.profile, ["profile form member-1"]],
  ["appearance", copy.settings.appearance, ["theme picker"]],
  ["emails", copy.settings.emails.title, ["emails switch"]],
  ["device-photos", copy.settings.devicePhotos.title, ["device photos member-1"]],
  ["blocked", copy.block.listTitle, ["blocked list"]],
  ["family-links", copy.shared.linksTitle, ["family links list"]],
  ["help", copy.settings.help, [DISCLAIMER]],
  ["account", copy.settings.account, ["signs in with google", "delete account 1204 site-key"]],
];
const PARTS = SECTIONS.flatMap(([, , holds]) => holds);

describe("each Settings page", () => {
  for (const [section, title, holds] of SECTIONS) {
    it(`/settings/${section} holds its own part and no other, under its own title, with a way back to the list`, async () => {
      const { container } = await open(section);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
      expect(PARTS.filter((part) => screen.queryByText(part))).toEqual(holds);
      const back = screen.getByRole("link", { name: copy.settings.back });
      expect(back).toHaveAttribute("href", "/settings");
      // A wider screen has the list itself beside the page.
      expect(back).toHaveClass("md:hidden");
      expect((await generateMetadata(params(section))).title).toBe(title);
      expect(await axe(container)).toHaveNoViolations();
    });
  }

  it("is a real not-found, from its layout and from its page alike, when there is no such section", async () => {
    for (const section of ["nothing", "directory", "review", "admin", "constructor"]) {
      await expect(SectionLayout({ children: null, ...params(section) })).rejects.toThrow("not-found");
      await expect(SectionPage(params(section))).rejects.toThrow("not-found");
    }
  });

  it("checks the member itself, list and sections alike, before anything else", async () => {
    requireVouched.mockRejectedValue(new Error("redirect /login"));
    for (const opened of [
      () => SettingsPage(),
      () => SettingsLayout({ children: null }),
      () => SectionLayout({ children: null, ...params("nothing") }),
      () => SectionPage(params("nothing")),
      ...SECTIONS.map(([section]) => () => SectionPage(params(section))),
    ]) await expect(opened()).rejects.toThrow("redirect /login");
  });

  it("asks nothing about the member for an outline fetched ahead, which has the section's title already", async () => {
    asked.onlyForOutline = true;
    requireVouched.mockClear();
    pathname = "/settings/blocked";
    await inSettings(await SectionLayout({ children: "outline", ...params("blocked") }));
    expect(screen.getByRole("heading", { level: 1, name: copy.block.listTitle })).toBeInTheDocument();
    expect(requireVouched).not.toHaveBeenCalled();
  });
});

describe("the Settings list", () => {
  const rows = () => within(screen.getByRole("navigation", { name: copy.settings.list })).getAllByRole("link").map((link) => link.textContent);
  const everyone = SECTIONS.map(([, title]) => title);

  it("has the profile beside it on a wide screen, under a smaller heading than the page's own", async () => {
    await openList();
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: copy.settings.profile })).toBeInTheDocument();
    expect(screen.getByText("profile form member-1")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: copy.settings.back })).not.toBeInTheDocument();
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("shows each member only what their role and the settings open", async () => {
    for (const [role, vouching, extra] of [
      ["alumnus", false, []],
      ["alumnus", true, [copy.nav.directory]],
      ["admin", false, [copy.nav.review]],
      ["admin", true, [copy.nav.directory, copy.nav.review]],
    ] as const) {
      signedInAs(role, vouching);
      const { unmount } = await openList();
      expect(rows(), `${role} ${vouching}`).toEqual([...everyone.slice(0, 6), ...extra, ...everyone.slice(6)]);
      unmount();
    }
  });
});

describe("what the sections hold", () => {
  it("Account has Sign out as a plain form, then Delete my account", async () => {
    await open("account");
    const signOut = screen.getByRole("button", { name: copy.signOut });
    expect(signOut.closest("form")).toHaveAttribute("action", "/auth/sign-out");
    expect(signOut.closest("form")).toHaveAttribute("method", "post");
    expect(signOut.compareDocumentPosition(screen.getByText("delete account 1204 site-key")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Help links every member to the rules and privacy pages, and offers the one contact address as a mailto: link", async () => {
    await open("help");
    expect(screen.getByRole("link", { name: copy.rules.title })).toHaveAttribute("href", PUBLIC_PATHS.rules);
    expect(screen.getByRole("link", { name: copy.privacy.title })).toHaveAttribute("href", PUBLIC_PATHS.privacy);
    expect(screen.getByText(copy.settings.contact, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: CONTACT_EMAIL })).toHaveAttribute("href", contactHref);
  });
});
