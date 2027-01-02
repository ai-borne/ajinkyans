import { createServerClient } from "@supabase/ssr";
import type { BrowserContext, Page } from "@playwright/test";
import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { FEED_PARAMS, FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { BOT_CHECK } from "../lib/bot-check.ts";
import { E2E_ADDRESSES, FAKE_KEYS } from "../lib/e2e-env.ts";
import { samplePhotonImage } from "../lib/image-fixtures.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import type { PhotoLayout } from "../lib/photo-layout.ts";
import { PHOTO_LAYOUT_COOKIE } from "../lib/photo-layout-cookie.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { HOURS_AGO } from "./fake-auth.ts";
import { FEED_PHOTOS, MEMBER_EMAIL } from "./fake-data.ts";
import { expect, test as base } from "./policy-reports.ts";

// What every member test starts from: a browser signed in as the made-up member, with made-up pictures, that can reach
// nothing but the test's own two servers.

type SessionCookie = { name: string; value: string };

// Signs in through the library the app itself uses, so the cookies are exactly the ones the app reads.
async function sessionCookies(email: string, password: string): Promise<SessionCookie[]> {
  const kept: SessionCookie[] = [];
  const client = createServerClient(E2E_ADDRESSES.backend, FAKE_KEYS.anon, {
    cookies: {
      getAll: () => [],
      setAll: (cookies) => {
        for (const { name, value } of cookies) if (value) kept.push({ name, value });
      },
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return kept;
}

/** Signs a browser in as a made-up member, in place of whoever was: now, or hours ago, so that the sign-in has to be renewed first. */
export async function signIn(context: BrowserContext, email: string, { hoursAgo = false } = {}): Promise<void> {
  await context.addCookies((await sessionCookies(email, hoursAgo ? HOURS_AGO : "made-up")).map((cookie) => ({ ...cookie, url: E2E_ADDRESSES.member })));
}

const LOCAL = new Set<string>([E2E_ADDRESSES.member, E2E_ADDRESSES.backend]);
// Members' and family links' addresses alike.
const PICTURE = "**/photos/*/image/*";

// signedInAs: null is a visitor who is not signed in.
// "real": pictures come from the app's own server and its local storage (e2e/device-photos.ts fills it), service worker and all.
type Fixtures = { signedInAs: string | null; pictures: "made-up" | "real"; memberPage: Page };
type WorkerFixtures = { picture: Buffer };

export const test = base.extend<Fixtures, WorkerFixtures>({
  picture: [
    // Playwright reads the first argument's names, so it must be written as an empty pattern.
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const image = samplePhotonImage({ width: 480, height: 360, seed: 3 });
      const bytes = Buffer.from(image.get_bytes_jpeg(80));
      image.free();
      await provide(bytes);
    },
    { scope: "worker" },
  ],
  signedInAs: [MEMBER_EMAIL, { option: true }],
  pictures: ["made-up", { option: true }],
  memberPage: async ({ page, context, picture, pictures, signedInAs }, provide) => {
    const outside: string[] = [];
    const failed: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 500) failed.push(`${response.status()} ${response.url()}`);
    });
    if (signedInAs) await signIn(context, signedInAs);
    await context.route(
      (url) => url.protocol.startsWith("http") && !LOCAL.has(url.origin),
      (route) => {
        // The bot check is the one outside script the app loads. It is stopped, and any other outside request fails the test.
        const { origin } = new URL(route.request().url());
        if (origin !== BOT_CHECK) outside.push(origin);
        return route.abort();
      },
    );
    if (pictures === "made-up") await context.route(PICTURE, (route) => route.fulfill({ contentType: "image/jpeg", body: picture }));
    await provide(page);
    expect(outside, "requests that left this computer").toEqual([]);
    expect(failed, "answers that were server errors").toEqual([]);
  },
});

/** Has the browser remember Grid or Single, as the member's own choice does. Any words can be given, as anybody can write a cookie. */
export const remember = (context: BrowserContext, baseURL: string, layout: string) => context.addCookies([{ name: PHOTO_LAYOUT_COOKIE, value: layout, url: baseURL }]);

/** Every post on the screen, by its first photograph: its square in the grid, or the first of its photographs shown whole. */
export const tiles = (page: Page) => page.locator("button[data-photo-id]:first-child");

/**
 * The first page of the Feed (or of a batch) is on the screen, in order. More may follow it by themselves: on an upright tablet
 * the end of the first page is in sight from the start, and the next then comes without a tap.
 */
export async function firstPageShown(page: Page, batch?: number): Promise<void> {
  const ids = FEED_PHOTOS.filter((row) => batch === undefined || row.batch_year === batch)
    .slice(0, PHOTO_PAGE_SIZE)
    .map(({ id }) => id);
  await expect.poll(() => tiles(page).evaluateAll((all, count) => all.slice(0, count).map((tile) => (tile as HTMLElement).dataset.photoId), ids.length)).toEqual(ids);
}

/** Goes down a list, as a member reading on does, until it shows this many photographs. */
export async function readOn(page: Page, count: number): Promise<void> {
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    expect(await tiles(page).count()).toBe(count);
  }).toPass();
}

/** The avatar in the header, the one way into Settings. */
export const avatar = (page: Page) => page.getByRole("banner").locator(`a[href="${MEMBER_PATHS.settings}"]`);

/** One of the three tabs, wherever this width shows them. */
export const tab = (page: Page, name: string) => page.getByRole("navigation", { name: copy.nav.tabsLabel }).getByRole("link", { name, exact: true }).locator("visible=true");

/** The photographs are on the page before its script is, so a test that taps one waits until a tap would be heard. */
export async function live(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const controls = [...document.querySelectorAll("button, a[href]")];
    return controls.length > 0 && controls.every((control) => Object.keys(control).some((key) => key.startsWith("__reactProps$")));
  });
}

/** The line goes, for a member whose page is open. While its own scripts still come, a page without one says that it could not load. */
export async function loseTheLine(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.context().setOffline(true);
}

/** The times this browser itself asks for the first page of the Feed or a batch. The next page, read ahead, is not one of them. */
export function feedReads(page: Page): string[] {
  const reads: string[] = [];
  page.on("request", (request) => {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === FEED_PATH && !searchParams.has(FEED_PARAMS.mine) && !searchParams.has(FEED_PARAMS.id) && !searchParams.has(FEED_PARAMS.postId)) reads.push(request.url());
  });
  return reads;
}

export { expect };

/** The top bar's button that shows the photographs the other way. It is there only while they are not shown that way already. */
export const showAs = (page: Page, layout: PhotoLayout) => page.getByRole("button", { name: copy.archive.showAs(copy.archive.layouts[layout]), exact: true });

/** Puts the page about that far below its top, with the top bar in sight: it comes back when a member scrolls up a little. */
export async function scrollUpTo(page: Page, top: number) {
  for (const distance of [top, -40]) {
    await page.evaluate((distance) => window.scrollBy({ top: distance, behavior: "instant" }), distance);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  await expect(page.locator(`[${PHOTO_BAR}]`)).not.toHaveAttribute("data-away");
  // It slides in, and what stands under it is measured from where it comes to rest.
  await expect.poll(() => page.locator(`[${PHOTO_BAR}]`).evaluate((bar) => bar.getBoundingClientRect().top)).toBe(0);
}
