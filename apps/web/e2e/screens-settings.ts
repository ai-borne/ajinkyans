import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { add, post } from "./adding.ts";
import { ADMIN_EMAIL, APPLE_EMAIL } from "./fake-accounts.ts";
import { DELETION } from "./fake-data.ts";
import { avatar, expect, live } from "./member.ts";
import { button, heading, photographsShown, sheet, sheetFrom, type Opened, type Screen } from "./screen-parts.ts";
import { changeCity, openAccount, SETTINGS_PAGES, settingsAddress, settingsRow } from "./settings.ts";
import { standInForUploads } from "./upload-route.ts";

// The screens of Settings, for the list in e2e/screens.ts.

export const SETTINGS_SCREENS: readonly Screen[] = [
  {
    name: "Settings, for an admin",
    path: MEMBER_PATHS.settings,
    as: ADMIN_EMAIL,
    ready: async ({ page }) => {
      await expect(heading(page, copy.nav.settings)).toBeVisible();
      await expect(settingsRow(page, copy.nav.review)).toBeVisible();
      await expect(settingsRow(page, copy.nav.directory)).toBeVisible();
    },
  },
  ...SETTINGS_PAGES.map(({ id, title, holds }) => ({
    name: `Settings: ${title}`,
    path: settingsAddress(id),
    ready: async ({ page }: Opened) => {
      await expect(heading(page, title)).toBeVisible();
      await expect(holds(page)).toBeVisible();
    },
  })),
  {
    name: "Settings: a changed profile, with Save",
    path: settingsAddress("profile"),
    ready: async ({ page }) => {
      await changeCity(page);
      await expect(button(page, copy.profile.save)).toBeVisible();
    },
  },
  {
    name: "the question before leaving a changed profile",
    path: settingsAddress("profile"),
    ready: async ({ page }) => {
      await changeCity(page);
      await avatar(page).click();
      await expect(sheet(page, copy.profile.unsaved.title).getByText(copy.profile.unsaved.body)).toBeVisible();
    },
  },
  {
    name: "sign-out sheet, with a photograph not sent yet",
    path: MEMBER_PATHS.feed,
    before: async (context) => {
      await standInForUploads(context, { "made-up.jpg": "lost" });
    },
    ready: async ({ page, picture }) => {
      await photographsShown(page);
      await live(page);
      await post(await add(page, ["made-up.jpg"], picture), 1);
      await expect(page.getByText(copy.status.adding(1, 1), { exact: true })).toBeVisible();
      await openAccount(page);
      await button(page, copy.signOut).click();
      await expect(sheet(page, copy.leaving.title).getByText(copy.status.notSent(1))).toBeVisible();
    },
  },
  {
    name: "delete-account sheet",
    path: settingsAddress("account"),
    ready: async ({ page, picture }) => {
      const words = copy.settings.deleteAccount;
      await sheetFrom(words.open, words.title)({ page, picture });
      await expect(page.getByText(words.photographs(DELETION.photographs))).toBeVisible();
    },
  },
  {
    name: "delete-account sheet, with Apple connected",
    path: settingsAddress("account"),
    as: APPLE_EMAIL,
    ready: async ({ page, picture }) => {
      const words = copy.settings.deleteAccount;
      await sheetFrom(words.open, words.title)({ page, picture });
      await expect(button(page, words.apple.confirm)).toBeVisible();
    },
  },
];
