import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { SHARE_COOKIE } from "../lib/family-cookie.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { ADMIN_EMAIL, NEWCOMER_EMAIL, WAITING_EMAIL } from "./fake-accounts.ts";
import { FEED_PHOTOS, MEMBER } from "./fake-data.ts";
import { FAMILY_HASH, PENDING } from "./fake-screens.ts";
import { expect, test } from "./member.ts";

// The screens beyond the four tabs, opened by whoever may see them. Each fails on anything the content policy would stop
// (policy-reports.ts), on a server error and on a request that leaves this computer (member.ts).

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const pictureShown = (page: Page) =>
  expect.poll(() => page.locator("main img").first().evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

test("the notices page lists a notice", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.notifications);
  await expect(heading(page, copy.notices.title)).toBeVisible();
  await expect(page.getByText(copy.notices.tagged(MEMBER.school_number))).toBeVisible();
});

test("the directory lists who is waiting", async ({ memberPage: page }) => {
  await page.goto("/directory");
  await expect(heading(page, copy.directory.title)).toBeVisible();
  await expect(page.getByText(PENDING[0]!.username)).toBeVisible();
});

test("a photograph's own page shows it", async ({ memberPage: page }) => {
  await page.goto(`/photo/${FEED_PHOTOS[1]!.id}`);
  await expect(page.getByRole("heading", { level: 2, name: copy.photo.details })).toBeVisible();
  await pictureShown(page);
});

test("a chosen photograph's preview shows in the upload sheet", async ({ memberPage: page, picture }) => {
  await page.goto(MEMBER_PATHS.me);
  await expect(page.locator("button[data-photo-id]").first().getByRole("img")).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: copy.profile.addPhotograph }).click();
  const sheet = page.getByRole("dialog", { name: copy.upload.title });
  await sheet.locator('input[type="file"]').setInputFiles({ name: "made-up.jpg", mimeType: "image/jpeg", buffer: picture });
  await expect.poll(() => sheet.locator("li img").first().evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test("a family link's view shows its photographs", async ({ memberPage: page, context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL! }]);
  await page.goto("/shared");
  await expect(heading(page, copy.shared.batchTitle(MEMBER.passout_year))).toBeVisible();
  await pictureShown(page);
});

test.describe("an admin", () => {
  test.use({ signedInAs: ADMIN_EMAIL });
  test("sees held and reported photographs in Review", async ({ memberPage: page }) => {
    await page.goto(MEMBER_PATHS.review);
    await expect(heading(page, copy.review.title)).toBeVisible();
    await expect(page.getByText(copy.review.total(1))).toBeVisible();
    await pictureShown(page);
  });
});

test.describe("someone waiting to be confirmed", () => {
  test.use({ signedInAs: WAITING_EMAIL });
  test("sees the waiting page", async ({ memberPage: page }) => {
    await page.goto("/waiting");
    await expect(heading(page, copy.waiting.title)).toBeVisible();
  });
});

test.describe("someone with no profile yet", () => {
  test.use({ signedInAs: NEWCOMER_EMAIL });
  test("sees the profile form", async ({ memberPage: page }) => {
    await page.goto("/onboarding");
    await expect(heading(page, copy.profile.onboardingTitle)).toBeVisible();
  });
});
