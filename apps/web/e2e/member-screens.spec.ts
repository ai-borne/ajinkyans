import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { accessibilityProblems } from "./axe.ts";
import { BLOCKED, MEMBER, UNREAD } from "./fake-data.ts";
import { expect, test } from "./member.ts";
import { SCHEMES } from "./schemes.ts";

// The member screens in the real build, signed in as a made-up member of a made-up database (e2e/fake-backend.ts), in
// Chromium and WebKit at every size in e2e/member-projects.ts.

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const tiles = (page: Page) => page.locator("button[data-photo-id]");

async function photographsShown(page: Page) {
  await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
}

const screens = [
  {
    name: "Feed",
    path: MEMBER_PATHS.feed,
    ready: async (page: Page) => {
      await expect(heading(page, copy.nav.feed)).toBeVisible();
      await photographsShown(page);
      await expect(page.getByRole("link", { name: copy.nav.bell(UNREAD) })).toBeVisible();
    },
  },
  {
    name: "Batch",
    path: `/batch/${MEMBER.passout_year}`,
    ready: async (page: Page) => {
      await expect(heading(page, copy.batch.title(MEMBER.passout_year))).toBeVisible();
      await photographsShown(page);
    },
  },
  {
    name: "Me",
    path: MEMBER_PATHS.me,
    ready: async (page: Page) => {
      await expect(heading(page, copy.profile.meTitle)).toBeVisible();
      await photographsShown(page);
      await expect(page.getByRole("button", { name: copy.archive.waitingForReview })).toBeVisible();
    },
  },
  {
    name: "viewer",
    path: MEMBER_PATHS.feed,
    ready: async (page: Page) => {
      await tiles(page).first().click();
      const viewer = page.getByRole("dialog");
      await expect(viewer.getByRole("img")).toBeVisible();
      await expect(viewer.getByRole("button", { name: copy.archive.close })).toBeVisible();
      await expect(viewer.getByRole("button", { name: copy.archive.next })).toBeEnabled();
    },
  },
  {
    name: "upload sheet",
    path: MEMBER_PATHS.me,
    ready: async (page: Page) => {
      // The photographs are drawn by the page's own script, so once they show, the Add button works too.
      await photographsShown(page);
      await page.getByRole("button", { name: copy.profile.addPhotograph }).click();
      const sheet = page.getByRole("dialog", { name: copy.upload.title });
      await expect(sheet.getByText(copy.upload.lede)).toBeVisible();
    },
  },
  {
    name: "Settings",
    path: MEMBER_PATHS.settings,
    ready: async (page: Page) => {
      await expect(heading(page, copy.nav.settings)).toBeVisible();
      await expect(page.getByLabel(copy.profile.username)).toHaveValue(MEMBER.username);
      await expect(page.getByText(BLOCKED[0]!.username!)).toBeVisible();
      await expect(page.getByText(copy.shared.linksEmpty)).toBeVisible();
      await expect(page.getByRole("button", { name: copy.signOut })).toBeVisible();
    },
  },
] as const;

for (const scheme of SCHEMES) {
  test.describe(`in ${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    for (const { name, path, ready } of screens) {
      test(`${name} opens, fits the width and has no accessibility problem`, async ({ memberPage: page }) => {
        expect((await page.goto(path))?.status()).toBe(200);
        await ready(page);
        // Against the screen's own width: a phone's browser widens window.innerWidth to hold a page that is too wide.
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
        expect(await accessibilityProblems(page)).toEqual([]);
      });
    }

    test("sign-out goes to the home page and closes the member screens", async ({ memberPage: page }) => {
      await page.goto(MEMBER_PATHS.settings);
      await page.getByRole("button", { name: copy.signOut }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/");
      await expect(heading(page, copy.home.title)).toBeVisible();
      expect(await accessibilityProblems(page)).toEqual([]);
      await page.goto(MEMBER_PATHS.feed);
      await expect(page).toHaveURL((url) => url.pathname === "/login");
    });
  });
}
