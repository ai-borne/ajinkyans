import type { Page } from "@playwright/test";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { FEED_PHOTOS, MEMBER, MEMBER_EMAIL } from "./fake-data.ts";
import { expect, live, test } from "./member.ts";
import { hold } from "./still.ts";
import { heading, isPrefetch, PLACES, RESPONDS_WITHIN_MS, TABS, timeToKeptPage, timeToPlaceholder, untilQuiet } from "./taps.ts";

// The first taps after a screen is opened by its address, in the real build. Nothing from the network may reach the browser
// between the tap and the outline, neither a page nor an outline nor a script: whatever the outline needs must be here already.

const EVERYTHING = "**/*";

const place = (path: string) => PLACES.find((each) => each.path === path)!;
type Place = (typeof PLACES)[number];

async function open(page: Page, { path, title }: Place): Promise<() => Promise<void>> {
  const quiet = untilQuiet(page);
  // On a slow machine the page is quiet for a moment before the frame asks for its outlines, so quiet only counts after that.
  const outlinesAsked = PLACES.map((each) => page.waitForRequest((request) => isPrefetch(request) && new URL(request.url()).pathname === each.path));
  await page.goto(path);
  await expect(heading(page, title)).toBeVisible();
  await live(page);
  await Promise.all(outlinesAsked);
  await quiet();
  return quiet;
}

async function goTo(page: Page, { path, title, link }: Place, quiet: () => Promise<void>) {
  await link(page).click();
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
  await expect(heading(page, title)).toBeVisible();
  await quiet();
}

const isTab = (path: string) => TABS.some((each) => each.path === path);

/** `seen` when that screen was open a moment ago: a tab is then kept whole, and any other screen shows its outline. */
async function answersAloneTo(page: Page, { path, title, link }: Place, seen = false) {
  const release = await hold(page, EVERYTHING);
  const answer = seen && isTab(path) ? timeToKeptPage(page, link(page), title) : timeToPlaceholder(page, link(page));
  expect(await answer).toBeLessThan(RESPONDS_WITHIN_MS);
  release();
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
  await expect(heading(page, title)).toBeVisible();
}

for (const opened of PLACES) {
  test(`${opened.path}, opened by its address, answers at once on the first tap back, a tab with its photographs`, async ({ memberPage: page }) => {
    const quiet = await open(page, opened);
    await goTo(page, place(opened.path === MEMBER_PATHS.settings ? MEMBER_PATHS.notifications : MEMBER_PATHS.settings), quiet);
    await answersAloneTo(page, opened, true);
  });
}

// There are two kinds of outline, one of lines and one of squares, and neither screen here has the other's parts on it already.
for (const [from, to] of [[MEMBER_PATHS.me, MEMBER_PATHS.settings], [MEMBER_PATHS.settings, MEMBER_PATHS.feed]] as const) {
  test(`the first tap on ${to}, after ${from} is opened by its address, needs nothing more from the network`, async ({ memberPage: page }) => {
    await open(page, place(from));
    await answersAloneTo(page, place(to));
  });
}

test("the first tap back is as quick when the screen was read again meanwhile, as it is after something is saved on it", async ({ memberPage: page }) => {
  const me = place(MEMBER_PATHS.me);
  const quiet = await open(page, me);
  const readAgain = page.waitForResponse((response) => new URL(response.url()).pathname === me.path && !isPrefetch(response.request()));
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  await readAgain;
  await quiet();
  await goTo(page, place(MEMBER_PATHS.settings), quiet);
  await answersAloneTo(page, me, true);
});

test("the open screen's outline is asked for once, costs the database nothing and holds nothing of the member's", async ({ memberPage: page }) => {
  const asked: string[] = [];
  const answers: Promise<{ body: string; timing: string }>[] = [];
  page.on("response", (response) => {
    if (!isPrefetch(response.request())) return;
    asked.push(new URL(response.url()).pathname);
    answers.push(Promise.all([response.text(), response.headerValue("server-timing")]).then(([body, timing]) => ({ body, timing: timing ?? "" })));
  });
  await open(page, place(MEMBER_PATHS.feed));
  expect(asked.filter((path) => path === MEMBER_PATHS.feed)).toHaveLength(1);
  for (const { body, timing } of await Promise.all(answers)) {
    expect(timing).toContain("total");
    expect(timing).not.toContain("rpc-");
    for (const hidden of [MEMBER.id, MEMBER.username, MEMBER_EMAIL, FEED_PHOTOS[0]!.id]) expect(body).not.toContain(hidden);
  }
});

for (const { asks, reducedMotion, moves } of [
  { asks: "asks for less movement", reducedMotion: "reduce", moves: false },
  { asks: "does not", reducedMotion: "no-preference", moves: true },
] as const) {
  test(`an outline ${moves ? "moves" : "holds still"} for a visitor who ${asks}`, async ({ memberPage: page }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, place(MEMBER_PATHS.me));
    for (const [path, shapes] of [[MEMBER_PATHS.settings, "[data-skeleton-line]"], [MEMBER_PATHS.feed, "[data-skeleton-tile]"]] as const) {
      const release = await hold(page, EVERYTHING);
      await place(path).link(page).click();
      await expect(page.locator(shapes).first()).toBeAttached();
      const names = await page.locator(shapes).evaluateAll((all) => all.map((shape) => getComputedStyle(shape).animationName));
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name !== "none", `${path} ${name}`).toBe(moves);
      release();
      await expect(heading(page, place(path).title)).toBeVisible();
      await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
    }
  });
}
