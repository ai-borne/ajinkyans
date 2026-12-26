import type { BrowserContext, Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { SHARE_COOKIE } from "../lib/family-cookie.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PUBLIC_PATHS } from "../lib/public-paths.ts";
import { RETIRED_LINK_PAGE } from "../lib/retired-links.ts";
import { ADMIN_EMAIL, NEWCOMER_EMAIL, WAITING_EMAIL } from "./fake-accounts.ts";
import { DELETION, EMPTY_BATCH, FEED_PHOTOS, MEMBER, UNREAD, uuid } from "./fake-data.ts";
import { FAMILY_HASH, PENDING } from "./fake-screens.ts";
import { add, openCheck, post, postUntilCheck } from "./adding.ts";
import { avatar, expect, live, remember, tiles } from "./member.ts";
import { changeCity, openAccount, SETTINGS_PAGES, settingsAddress, settingsRow } from "./settings.ts";
import { needACheck, standInForUploads } from "./upload-route.ts";
import { openDetails } from "./viewer.ts";

// Every screen the app has, and how a test gets to it: who is looking, the address, and what must be there before it is
// measured. The checks that hold for all of them (e2e/member-screens.spec.ts) go through this one list.

/** The member has chosen to see photographs one at a time. */
const oneAtATime = (context: BrowserContext, baseURL: string) => remember(context, baseURL, "single");

type Opened = { page: Page; picture: Buffer };
export type Screen = {
  name: string;
  path: string;
  /** Who is signed in: the made-up member unless said, and null for nobody. */
  as?: string | null;
  status?: number;
  /** Anything the browser needs before the address is opened. */
  before?: (context: BrowserContext, baseURL: string) => Promise<void>;
  ready: (opened: Opened) => Promise<void>;
};

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const button = (within: Page | Locator, name: string) => within.getByRole("button", { name, exact: true });
const sheet = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const pictureShown = (image: Locator) => expect.poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

async function photographsShown(page: Page) {
  await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
}

const titled = (title: string) => async ({ page }: Opened) => expect(heading(page, title)).toBeVisible();

async function openViewer(page: Page): Promise<Locator> {
  await live(page);
  // The second photograph is somebody else's, so it has every action: Like and Share in its row, and Report in its menu.
  await tiles(page).nth(1).click();
  const viewer = page.getByRole("dialog");
  // Sharp, with a neighbour ready on each side.
  await expect(viewer.getByRole("img")).toHaveCSS("opacity", "1");
  await expect(viewer.locator("[data-viewer-photo]")).toHaveCount(3);
  return viewer;
}

async function openReport(page: Page): Promise<Locator> {
  await (await openMenu(page)).getByRole("menuitem", { name: copy.report.open }).click();
  const report = sheet(page, copy.report.title);
  await expect(report.getByRole("heading", { name: copy.report.title })).toBeVisible();
  return report;
}

async function openMenu(page: Page): Promise<Locator> {
  const viewer = await openViewer(page);
  await button(viewer, copy.photo.more).click();
  await expect(viewer.getByRole("menuitem")).toHaveText([copy.photo.details, copy.report.open]);
  return viewer;
}

/** A sheet opened by a button on a page. */
const sheetFrom = (opener: string, title: string) => async ({ page }: Opened) => {
  await live(page);
  await button(page, opener).click();
  await expect(sheet(page, title).getByRole("heading", { name: title })).toBeVisible();
};

const viewerDetails = async ({ page }: Opened) => {
  await openViewer(page);
  await expect((await openDetails(page)).getByRole("heading", { name: copy.photo.details })).toBeVisible();
};

export const SCREENS: readonly Screen[] = [
  { name: "home", path: "/", as: null, ready: titled(copy.home.title) },
  { name: "sign-in", path: "/login", as: null, ready: titled(copy.login.title) },
  { name: "sign-in, after a sign-in that did not finish", path: "/login?error=oauth", as: null, ready: async ({ page }) => expect(page.getByText(copy.login.expired)).toBeVisible() },
  { name: "rules", path: PUBLIC_PATHS.rules, as: null, ready: titled(copy.rules.title) },
  { name: "privacy", path: PUBLIC_PATHS.privacy, as: null, ready: titled(copy.privacy.title) },
  { name: "retired link", path: RETIRED_LINK_PAGE, as: null, ready: titled(copy.retired.title) },
  { name: "batch for a visitor", path: `/batch/${MEMBER.passout_year}`, as: null, ready: titled(copy.batch.title(MEMBER.passout_year)) },
  {
    name: "family link",
    path: "/shared",
    as: null,
    before: (context, baseURL) => context.addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL }]),
    ready: async ({ page }) => {
      await expect(heading(page, copy.shared.batchTitle(MEMBER.passout_year))).toBeVisible();
      await photographsShown(page);
    },
  },
  {
    name: "family link, one photograph at a time",
    path: "/shared",
    as: null,
    before: async (context, baseURL) => {
      await oneAtATime(context, baseURL);
      await context.addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL }]);
    },
    ready: async ({ page }) => photographsShown(page),
  },
  { name: "family link that has ended", path: "/shared?notice=ended", as: null, ready: titled(copy.shared.title) },
  { name: "profile form for a newcomer", path: "/onboarding", as: NEWCOMER_EMAIL, ready: titled(copy.profile.onboardingTitle) },
  { name: "waiting", path: "/waiting", as: WAITING_EMAIL, ready: titled(copy.waiting.title) },
  {
    name: "Feed",
    path: MEMBER_PATHS.feed,
    ready: async ({ page }) => {
      await expect(heading(page, copy.nav.feed)).toBeVisible();
      await photographsShown(page);
      await expect(page.getByRole("link", { name: copy.nav.bell(UNREAD) })).toBeVisible();
    },
  },
  {
    name: "Feed, offline",
    path: MEMBER_PATHS.feed,
    ready: async ({ page }) => {
      await photographsShown(page);
      await live(page);
      await page.context().setOffline(true);
      await expect(page.getByText(copy.status.offline, { exact: true })).toBeVisible();
    },
  },
  {
    name: "Feed, one photograph at a time",
    path: MEMBER_PATHS.feed,
    before: oneAtATime,
    ready: async ({ page }) => {
      await photographsShown(page);
      await expect(page.getByRole("group", { name: copy.likes.actions }).first()).toBeVisible();
    },
  },
  { name: "Batch with no photographs", path: `/batch/${EMPTY_BATCH}`, ready: async ({ page }) => expect(page.getByText(copy.archive.batchInvite(EMPTY_BATCH))).toBeVisible() },
  { name: "Filter sheet", path: MEMBER_PATHS.feed, ready: sheetFrom(copy.archive.filter, copy.archive.filtersTitle) },
  { name: "Share sheet", path: MEMBER_PATHS.feed, ready: sheetFrom(copy.share.open, copy.share.title) },
  {
    name: "Batch",
    path: `/batch/${MEMBER.passout_year}`,
    ready: async ({ page }) => {
      await expect(heading(page, copy.batch.title(MEMBER.passout_year))).toBeVisible();
      await photographsShown(page);
    },
  },
  {
    name: "Me",
    path: MEMBER_PATHS.me,
    ready: async ({ page }) => {
      await expect(heading(page, copy.profile.meTitle)).toBeVisible();
      await photographsShown(page);
      await expect(page.getByRole("button", { name: copy.archive.waitingForReview })).toBeVisible();
    },
  },
  {
    name: "upload sheet",
    path: MEMBER_PATHS.me,
    ready: async ({ page, picture }) => {
      await photographsShown(page);
      await live(page);
      const form = await add(page, ["made-up.jpg"], picture);
      await pictureShown(form.locator("li img").first());
      await expect(form.getByText(copy.upload.privacy)).toBeVisible();
      await form.getByText(copy.upload.details).click();
      await expect(form.getByLabel(copy.upload.tags)).toBeVisible();
    },
  },
  {
    name: "upload sheet, with a check that is needed",
    path: MEMBER_PATHS.feed,
    before: needACheck,
    ready: async ({ page, picture }) => void (await postUntilCheck(page, picture), await openCheck(page)),
  },
  { name: "viewer", path: MEMBER_PATHS.feed, ready: async ({ page }) => void (await openViewer(page)) },
  { name: "viewer's details", path: MEMBER_PATHS.feed, ready: viewerDetails },
  { name: "viewer's menu", path: MEMBER_PATHS.feed, ready: async ({ page }) => void (await openMenu(page)) },
  { name: "Report sheet", path: MEMBER_PATHS.feed, ready: async ({ page }) => void (await openReport(page)) },
  {
    name: "Report sheet, once sent",
    path: MEMBER_PATHS.feed,
    ready: async ({ page }) => {
      const report = await openReport(page);
      await report.getByText(copy.report.reasons.other, { exact: true }).click();
      await button(report, copy.report.send).click();
      await expect(report.getByText(copy.report.thanks)).toBeFocused();
    },
  },
  {
    name: "the question before a photograph is removed",
    path: `/photo/${FEED_PHOTOS[3]!.id}`,
    as: ADMIN_EMAIL,
    ready: async ({ page }) => {
      await live(page);
      await button(page, copy.photo.remove).click();
      await expect(page.getByText(copy.review.removeAsk)).toBeFocused();
    },
  },
  {
    name: "photograph's page",
    path: `/photo/${FEED_PHOTOS[1]!.id}`,
    ready: async ({ page }) => {
      await expect(page.getByRole("heading", { level: 2, name: copy.photo.details })).toBeVisible();
      await pictureShown(page.locator("main img").first());
    },
  },
  { name: "missing photograph", path: `/photo/${uuid(2, 999)}`, status: 404, ready: titled(copy.notFound) },
  {
    name: "notices",
    path: MEMBER_PATHS.notifications,
    ready: async ({ page }) => {
      await expect(heading(page, copy.notices.title)).toBeVisible();
      await expect(page.getByText(copy.notices.tagged(MEMBER.school_number))).toBeVisible();
    },
  },
  {
    name: "directory",
    path: "/directory",
    ready: async ({ page }) => {
      await expect(heading(page, copy.directory.title)).toBeVisible();
      await expect(page.getByText(PENDING[0]!.username)).toBeVisible();
    },
  },
  {
    name: "Review",
    path: MEMBER_PATHS.review,
    as: ADMIN_EMAIL,
    ready: async ({ page }) => {
      await expect(heading(page, copy.review.title)).toBeVisible();
      await expect(page.getByText(copy.review.total(1))).toBeVisible();
      await pictureShown(page.locator("main img").first());
    },
  },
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
];
