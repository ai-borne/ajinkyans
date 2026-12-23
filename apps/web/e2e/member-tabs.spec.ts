import type { Page, Request } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { E2E_ADDRESSES } from "../lib/e2e-env.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { FEED_PHOTOS, MEMBER, uuid } from "./fake-data.ts";
import { expect, test } from "./member.ts";

// Moving between the four tabs in the real build. A tab must answer the tap itself, with the server still working, and a
// list read a moment ago must not be read again.

const NO_SUCH_PHOTO = uuid(2, 999);

// How soon a tapped tab must show something, in the browser's own clock.
const RESPONDS_WITHIN_MS = 100;

const TABS = [
  { label: copy.nav.me, path: MEMBER_PATHS.me, title: copy.profile.meTitle },
  { label: copy.nav.settings, path: MEMBER_PATHS.settings, title: copy.nav.settings },
  { label: copy.nav.batch, path: `/batch/${MEMBER.passout_year}`, title: copy.batch.title(MEMBER.passout_year) },
  { label: copy.nav.feed, path: MEMBER_PATHS.feed, title: copy.nav.feed },
] as const;

const tab = (page: Page, name: string) => page.getByRole("navigation", { name: copy.nav.tabsLabel }).getByRole("link", { name, exact: true }).locator("visible=true");
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const bell = (page: Page) => page.getByRole("banner").locator(`a[href="${MEMBER_PATHS.notifications}"]`);
const isPrefetch = (request: Request) => request.headers()["next-router-prefetch"] !== undefined;
const isPage = (request: Request) => new URL(request.url()).searchParams.has("_rsc") && !isPrefetch(request);

async function openFeed(page: Page) {
  await page.goto(MEMBER_PATHS.feed);
  await expect(page.locator("button[data-photo-id]").first()).toBeVisible();
  // The tabs' placeholders are fetched as soon as the tabs are on screen.
  await page.waitForLoadState("networkidle");
}

// Milliseconds from the tap to the placeholder being in the page, timed inside the page so the test's own travel is not counted.
async function timeToPlaceholder(page: Page, label: string): Promise<number> {
  await page.evaluate(() => {
    const store = window as unknown as { answered: Promise<number> };
    store.answered = new Promise((resolve) => {
      document.addEventListener(
        "click",
        (event) => {
          const seen = () => document.querySelector("[data-loading-screen]") !== null;
          const watcher = new MutationObserver(() => {
            if (!seen()) return;
            watcher.disconnect();
            resolve(performance.now() - event.timeStamp);
          });
          watcher.observe(document.body, { childList: true, subtree: true });
        },
        { once: true, capture: true },
      );
    });
  });
  await tab(page, label).click();
  await expect(page.locator("[data-loading-screen]")).toBeVisible();
  return page.evaluate(() => (window as unknown as { answered: Promise<number> }).answered);
}

for (const { label, path, title } of TABS) {
  test(`${label} shows its placeholder at once while the server is held, then the page`, async ({ memberPage: page }) => {
    // Feed is where the others start, so it is reached from Me.
    if (path === MEMBER_PATHS.feed) {
      await page.goto(MEMBER_PATHS.me);
      await expect(heading(page, copy.profile.meTitle)).toBeVisible();
      await page.waitForLoadState("networkidle");
    } else await openFeed(page);

    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route((url) => url.pathname === path, async (route) => {
      if (isPage(route.request())) await held;
      await route.continue();
    });

    expect(await timeToPlaceholder(page, label)).toBeLessThan(RESPONDS_WITHIN_MS);
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(tab(page, label)).toHaveAttribute("aria-current", "page");
    // The placeholder brings no header of its own: the one on screen stays.
    await expect(bell(page)).toBeVisible();

    release();
    await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
    await expect(heading(page, title)).toBeVisible();
  });
}

test("coming back to Feed inside a minute shows its photographs without asking the database again", async ({ memberPage: page }) => {
  const feedReads: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/rpc/feed_photos") && request.postDataJSON().p_uploader === null) feedReads.push(request.url());
  });
  await openFeed(page);
  expect(feedReads).toHaveLength(1);
  await tab(page, copy.nav.settings).click();
  await expect(page.getByText(copy.shared.linksEmpty)).toBeVisible();
  await tab(page, copy.nav.feed).click();
  await expect(page.locator("button[data-photo-id]").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(feedReads).toHaveLength(1);
});

test("fetching the placeholders ahead asks the database nothing", async ({ memberPage: page }) => {
  const timings: Promise<string>[] = [];
  page.on("response", (response) => {
    if (isPrefetch(response.request())) timings.push(response.headerValue("server-timing").then((value) => value ?? ""));
  });
  await openFeed(page);
  const answers = await Promise.all(timings);
  expect(answers.length).toBeGreaterThanOrEqual(TABS.length - 1);
  for (const answer of answers) {
    expect(answer).toContain("total");
    expect(answer).not.toContain("rpc-");
  }
});

test("a made-up request for a placeholder opens no member page to a signed-out visitor", async ({ request }) => {
  for (const path of [MEMBER_PATHS.feed, MEMBER_PATHS.me, MEMBER_PATHS.settings, MEMBER_PATHS.review]) {
    for (const rsc of [{}, { rsc: "1" }] as Record<string, string>[]) {
      const response = await request.get(path, { maxRedirects: 0, headers: { ...rsc, "x-vinext-rsc-render-mode": "prefetch-loading-shell" } });
      const body = await response.text();
      expect(body, path).not.toContain(MEMBER.username);
      expect(body, path).not.toContain(MEMBER.id);
      expect(body, path).not.toContain(copy.settings.deleteAccount.open);
    }
  }
});

// A placeholder is sent before the page is finished, so the check has to come first or the answer would be a plain 200.
const GATED = [MEMBER_PATHS.feed, MEMBER_PATHS.me, MEMBER_PATHS.settings, MEMBER_PATHS.notifications, MEMBER_PATHS.review, "/directory", `/photo/${FEED_PHOTOS[0]!.id}`, "/enter"];

test("a signed-out visitor is still sent to sign in by the server itself, with no member screen drawn", async ({ request }) => {
  for (const path of GATED) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(new URL(response.headers().location!, E2E_ADDRESSES.member).pathname, path).toBe("/login");
  }
  expect((await request.get("/batch/not-a-year")).status()).toBe(404);
});

test("a member who is not an admin is sent from Review to the Feed by the server itself", async ({ memberPage: page }) => {
  const response = await page.request.get(MEMBER_PATHS.review, { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  await page.goto(MEMBER_PATHS.review);
  await expect(page).toHaveURL((url) => url.pathname === MEMBER_PATHS.feed);
  await expect(heading(page, copy.nav.feed)).toBeVisible();
});

test("a photograph that does not exist is a real not-found answer, and one that does is not", async ({ memberPage: page }) => {
  for (const id of [NO_SUCH_PHOTO, "not-an-id"]) {
    expect((await page.goto(`/photo/${id}`))?.status(), id).toBe(404);
    await expect(page.getByText(copy.notFound)).toBeVisible();
  }
  expect((await page.goto(`/photo/${FEED_PHOTOS[1]!.id}`))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: copy.photo.details })).toBeVisible();
});
