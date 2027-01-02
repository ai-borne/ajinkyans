import type { Locator, Page } from "@playwright/test";
import { copy, DISCLAIMER } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { settingsPage, type SettingsPage } from "../lib/settings-sections.ts";
import { BLOCKED, MEMBER } from "./fake-data.ts";
import { avatar, expect, live } from "./member.ts";
import { heading } from "./taps.ts";

// Settings as a member goes round it: the avatar, the list, and each section's own page.

type SectionId = SettingsPage["id"];

/** Something only that section shows, once it has everything it asked for. */
const HOLDS: Record<SectionId, (page: Page) => Locator> = {
  profile: (page) => page.getByLabel(copy.profile.username),
  appearance: (page) => page.getByRole("radio").first(),
  // On, as it is for somebody who never chose: only the server's answer switches it on.
  emails: (page) => page.getByRole("switch", { name: copy.settings.emails.tag, checked: true }),
  "device-photos": (page) => page.getByRole("switch", { name: copy.settings.devicePhotos.keep }),
  blocked: (page) => page.getByText(BLOCKED[0]!.username!),
  "family-links": (page) => page.getByText(copy.shared.linksEmpty),
  help: (page) => page.getByText(DISCLAIMER),
  account: (page) => page.getByRole("button", { name: copy.settings.deleteAccount.open }),
};

export const settingsAddress = (id: SectionId): string => settingsPage(id)!.href;
export const SETTINGS_PAGES = (Object.keys(HOLDS) as SectionId[]).map((id) => ({ id, title: settingsPage(id)!.title, holds: HOLDS[id] }));
export const SETTINGS_ADDRESSES: readonly string[] = [MEMBER_PATHS.settings, ...SETTINGS_PAGES.map(({ id }) => settingsAddress(id))];

export const settingsList = (page: Page) => page.getByRole("navigation", { name: copy.settings.list });
export const settingsRow = (page: Page, title: string) => settingsList(page).getByRole("link", { name: title, exact: true });

/** To Sign out and Delete my account, from any member page, as a member goes there. */
export async function openAccount(page: Page): Promise<void> {
  await avatar(page).click();
  await settingsRow(page, copy.settings.account).click();
}

/** In the account section, once that is all there. */
export const signOutButton = (page: Page): Locator => page.getByRole("button", { name: copy.signOut, exact: true });

/** To the profile form, from any member page, as a member goes there. */
export async function openProfile(page: Page): Promise<void> {
  await avatar(page).click();
  await settingsRow(page, settingsPage("profile")!.title).click();
  await HOLDS.profile(page).waitFor();
}

/** Types into the profile form, which is then unsaved. */
export async function changeCity(page: Page): Promise<string> {
  await live(page);
  const city = `${MEMBER.city ?? ""} by the well`.trim();
  await page.getByLabel(copy.profile.city).fill(city);
  // The page can be typed in some milliseconds before it stands guard over what was typed, and a test is quick enough to leave in
  // between. The mark in the history is the guard's own (lib/leave-guard-web.ts).
  await page.waitForFunction(() => (history.state as { unsaved?: boolean } | null)?.unsaved === true);
  return city;
}

export const city = (page: Page) => page.getByLabel(copy.profile.city);
export const save = (page: Page) => page.getByRole("button", { name: copy.profile.save, exact: true });
export const at = (page: Page, path: string) => expect(page).toHaveURL((url) => url.pathname === path);

/** The changes the browser sends to the member's profile. */
export function changesSent(page: Page): unknown[] {
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && new URL(request.url()).pathname === "/rest/v1/profiles") sent.push(request.postDataJSON());
  });
  return sent;
}

/** To the profile form from the tabs, so there is something to go back to. */
export async function openProfileFromMe(page: Page): Promise<void> {
  await page.goto(MEMBER_PATHS.me);
  await live(page);
  await avatar(page).click();
  await settingsRow(page, copy.settings.profile).click();
  await at(page, settingsAddress("profile"));
  await expect(heading(page, copy.settings.profile)).toBeVisible();
  await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
}
