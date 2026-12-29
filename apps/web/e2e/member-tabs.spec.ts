import type { Page, Request, Response } from "@playwright/test";
import { copy, DISCLAIMER } from "../content/copy/index.ts";
import { E2E_ADDRESSES } from "../lib/e2e-env.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { settingsPage } from "../lib/settings-sections.ts";
import { FEED_PHOTOS, MEMBER, uuid } from "./fake-data.ts";
import { avatar, expect, feedReads, live, tab, test, tiles } from "./member.ts";
import { changeCity, SETTINGS_ADDRESSES, settingsRow } from "./settings.ts";
import { bell, heading, isPrefetch, LIT_PLACES, PLACES, RESPONDS_WITHIN_MS, TABS, timeToPlaceholder, untilQuiet } from "./taps.ts";

// Moving between the three tabs, and to Settings by the avatar, in the real build. Each must answer the tap itself, with the server still working, and a
// list read a moment ago must not be read again.

const NO_SUCH_PHOTO = uuid(2, 999);

const isPage = (request: Request) => new URL(request.url()).searchParams.has("_rsc") && !isPrefetch(request);

async function openFeed(page: Page) {
  await page.goto(MEMBER_PATHS.feed);
  await expect(tiles(page).first()).toBeVisible();
  await live(page);
  // The tabs' placeholders are fetched as soon as the tabs are on screen.
  await page.waitForLoadState("networkidle");
}

for (const { path, title, link } of LIT_PLACES) {
  test(`${path} shows its placeholder at once while the server is held, then the page`, async ({ memberPage: page }) => {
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

    expect(await timeToPlaceholder(page, link(page))).toBeLessThan(RESPONDS_WITHIN_MS);
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(link(page)).toHaveAttribute("aria-current", "page");
    // The placeholder brings no header of its own: the one on screen stays.
    await expect(bell(page)).toBeVisible();

    release();
    await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
    await expect(heading(page, title)).toBeVisible();
  });
}

test("coming back to Feed inside a minute shows its photographs without asking the database again", async ({ memberPage: page }) => {
  const reads = feedReads(page);
  const answers: Response[] = [];
  await openFeed(page);
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === MEMBER_PATHS.feed) answers.push(response);
  });
  await avatar(page).click();
  await expect(page.getByRole("navigation", { name: copy.settings.list })).toBeVisible();
  await tab(page, copy.nav.feed).click();
  await expect(tiles(page).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  // Neither the browser, which was given the first page with the Feed itself, nor the server on its behalf.
  expect(reads).toEqual([]);
  // Read here and not as each one comes: an answer still being read when the test ends would fail the next test.
  for (const answer of answers) expect(await answer.headerValue("server-timing")).not.toContain("rpc-feed_posts");
});

/** Opens every tab once, so that each has been seen, and ends on the Feed. Then no page comes from the server until the test ends. */
async function seeEveryTab(page: Page) {
  const quiet = untilQuiet(page);
  await openFeed(page);
  for (const { label } of TABS) {
    await tab(page, label).click();
    await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
    await quiet();
  }
}

test("a tab seen a moment ago is back with its photographs at once, with the server still working", async ({ memberPage: page }) => {
  await seeEveryTab(page);
  await page.route((url) => url.searchParams.has("_rsc"), () => new Promise<void>(() => undefined));
  for (const { label, title } of [...TABS, ...TABS]) {
    await tab(page, label).click();
    await expect(heading(page, title)).toBeVisible();
    await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
    await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
  }
});

test("the first tap on a tab asks for its list while its page is still on the way, and only once", async ({ memberPage: page }) => {
  await openFeed(page);
  const reads = feedReads(page);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  const { label, path, title } = TABS.find((each) => each.label === copy.nav.batch)!;
  await page.route((url) => url.pathname === path, async (route) => {
    if (isPage(route.request())) await held;
    await route.continue();
  });
  await tab(page, label).click();
  await expect.poll(() => reads.length).toBe(1);
  release();
  await expect(heading(page, title)).toBeVisible();
  await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
  expect(reads).toHaveLength(1);
});

// A script that is only asked for once the page is here is one more journey, and React then holds the finished screen back for up to
// 0.3 seconds, because an outline was drawn a moment before.
for (const [from, to] of [[copy.nav.feed, copy.nav.batch], [copy.nav.feed, copy.nav.me], [copy.nav.me, copy.nav.feed]]) {
  test(`the first tap from ${from} to ${to} needs no script that is not here yet`, async ({ memberPage: page }) => {
    const place = (label: string) => TABS.find((each) => each.label === label)!;
    await page.goto(place(from).path);
    await expect(tiles(page).first()).toBeVisible();
    await live(page);
    await page.waitForLoadState("networkidle");
    const scripts: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.push(request.url());
    });
    await tab(page, to).click();
    await expect(heading(page, place(to).title)).toBeVisible();
    await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
    expect(scripts).toEqual([]);
  });
}

test("a change that is saved makes the tabs come from the server again", async ({ memberPage: page }) => {
  await seeEveryTab(page);
  await avatar(page).click();
  await settingsRow(page, settingsPage("profile")!.title).click();
  await changeCity(page);
  await page.getByRole("button", { name: copy.profile.save, exact: true }).click();
  await expect(page.getByText(copy.profile.updated)).toBeVisible();
  // Pressed with the message about the save still on show, right under the tabs on a wide screen.
  const asked = page.waitForRequest((request) => isPage(request) && new URL(request.url()).pathname === MEMBER_PATHS.me);
  await tab(page, copy.nav.me).click();
  await asked;
});

test("fetching the placeholders ahead asks the database nothing", async ({ memberPage: page }) => {
  const timings: Promise<string>[] = [];
  page.on("response", (response) => {
    if (isPrefetch(response.request())) timings.push(response.headerValue("server-timing").then((value) => value ?? ""));
  });
  await openFeed(page);
  const answers = await Promise.all(timings);
  expect(answers.length).toBeGreaterThanOrEqual(PLACES.length - 1);
  for (const answer of answers) {
    expect(answer).toContain("total");
    expect(answer).not.toContain("rpc-");
  }
});

test("a made-up request for a placeholder opens no member page to a signed-out visitor", async ({ request }) => {
  for (const path of [MEMBER_PATHS.feed, MEMBER_PATHS.me, ...SETTINGS_ADDRESSES, MEMBER_PATHS.review]) {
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
const GATED = [MEMBER_PATHS.feed, MEMBER_PATHS.me, ...SETTINGS_ADDRESSES, `${MEMBER_PATHS.settings}/nothing`, MEMBER_PATHS.notifications, MEMBER_PATHS.review, "/directory", `/photo/${FEED_PHOTOS[0]!.id}`, "/enter"];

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
    await expect(heading(page, copy.notFound)).toBeVisible();
  }
  // A batch that cannot be is refused by the same page, inside the same frame.
  expect((await page.goto("/batch/not-a-year"))?.status()).toBe(404);
  await expect(heading(page, copy.notFound)).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(1);
  // A member finds the footer's notice in Settings.
  await expect(page.getByText(DISCLAIMER)).toHaveCount(0);
  expect((await page.goto(`/photo/${FEED_PHOTOS[1]!.id}`))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: copy.photo.details })).toBeVisible();
});
