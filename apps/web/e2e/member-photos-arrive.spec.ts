import type { Page } from "@playwright/test";
import { FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { isFirstInSight } from "../lib/photo-layout.ts";
import { BATCH_COUNT, MEMBER, NOTE_WITH_A_SCRIPT } from "./fake-data.ts";
import { avatar, expect, feedReads, firstPageShown, live, tab, test, tiles } from "./member.ts";
import { hold, PICTURES, watchPlaces } from "./still.ts";
import { openDetails } from "./viewer.ts";

// The photographs on the Feed and on a Batch page as they arrive, in the real build: which come first, where they stand, which are
// asked for again, and that what a member wrote about one arrives as words only. What the server's own answer holds is in member-first-response.spec.ts.

const BATCH = `/batch/${MEMBER.passout_year}`;
const A_PICTURE = /\/photos\/[^/]+\/image\//;

const places = (page: Page) =>
  tiles(page).evaluateAll((all) =>
    all.map((tile) => {
      const { x, y, width, height } = tile.getBoundingClientRect();
      return [x, y + window.scrollY, width, height].map((value) => Math.round(value * 10) / 10);
    }),
  );

// On a slow line the photographs share it with the app's scripts, so the server says which of them the member sees first.
for (const path of [MEMBER_PATHS.feed, BATCH]) {
  test(`${path} asks for the photographs in sight ahead of everything after them, and for each of them once`, async ({ memberPage: page }) => {
    const asked: string[] = [];
    page.on("request", (request) => void (A_PICTURE.test(request.url()) && asked.push(request.url())));
    const response = (await page.goto(path))!;
    // A header can be kept or sent ahead by whatever stands between, so no photograph's address, with its signed link, goes there.
    expect((await response.headerValue("link")) ?? "").not.toMatch(A_PICTURE);
    await live(page);
    const marks = await tiles(page).locator("img").evaluateAll((all) => all.map((image) => [image.getAttribute("fetchpriority"), image.getAttribute("loading")]));
    expect(marks).toEqual(marks.map((_, place) => (isFirstInSight("grid", place) ? ["high", "eager"] : [null, "lazy"])));
    await page.waitForLoadState("networkidle");
    expect(asked).toHaveLength(new Set(asked).size);
  });
}

test("the squares are three, four or five across by the width, equal, and stay where they are as the pictures arrive", async ({ memberPage: page }) => {
  const release = await hold(page, PICTURES);
  await page.goto(MEMBER_PATHS.feed, { waitUntil: "commit" });
  await expect(tiles(page).first()).toBeAttached();
  await live(page);
  const before = await places(page);
  const width = page.viewportSize()!.width;
  expect(before.filter(([, y]) => y === before[0]![1])).toHaveLength(width < 632 ? 3 : width < 1056 ? 4 : 5);
  for (const [, , wide, high] of before) {
    expect(Math.abs(wide! - high!)).toBeLessThanOrEqual(0.2);
    expect(Math.abs(wide! - before[0]![2]!)).toBeLessThanOrEqual(0.2);
  }
  release();
  await expect(tiles(page).first().getByRole("img")).toHaveJSProperty("complete", true);
  await page.waitForLoadState("networkidle");
  expect((await places(page)).slice(0, before.length)).toEqual(before);
});

test("a tap on Batch reads its photographs from the browser alone, and the grid does not move as they arrive", async ({ memberPage: page }) => {
  const { seen, startAgain } = await watchPlaces(page);
  await page.goto(MEMBER_PATHS.settings);
  await live(page);
  await page.waitForLoadState("networkidle");
  const reads = feedReads(page);
  const answers: Promise<string | null>[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === BATCH) answers.push(response.headerValue("server-timing"));
  });
  // Long enough for each step (outline, page, photographs) to be on screen.
  await page.route(`**${FEED_PATH}**`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.fallback();
  });
  await startAgain();
  await tab(page, copy.nav.batch).click();
  await expect(tiles(page)).toHaveCount(BATCH_COUNT);
  await page.waitForLoadState("networkidle");
  expect(reads).toHaveLength(1);
  for (const timing of await Promise.all(answers)) expect(timing).not.toContain("rpc-feed_posts");
  expect(await seen()).toHaveLength(1);
});

test("a filter is read from the database, not picked out of the photographs in hand, and its sheet stays open meanwhile", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  const reads = feedReads(page);
  await page.getByRole("button", { name: copy.archive.filter }).click();
  const sheet = page.getByRole("dialog", { name: copy.archive.filtersTitle });
  await sheet.getByRole("combobox", { name: copy.archive.house }).selectOption({ index: 1 });
  // None of the made-up photographs has a house.
  await expect(page.getByText(copy.archive.empty)).toBeAttached();
  expect(reads.length).toBeGreaterThan(0);
  await expect(tiles(page)).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: copy.archive.clearFilters }).click();
  await sheet.getByRole("button", { name: copy.archive.showPhotographs }).click();
  await expect(sheet).toBeHidden();
  await firstPageShown(page);
});

test("Back to the Feed much later shows what the database says now, and not the photographs the page came with", async ({ memberPage: page }) => {
  await page.clock.install();
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await avatar(page).click();
  await expect(tiles(page)).toHaveCount(0);
  await page.clock.fastForward("10:00");
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**${FEED_PATH}**`, async (route) => {
    await held;
    await route.fallback();
  });
  const reads = feedReads(page);
  await page.goBack();
  await expect.poll(() => reads.length).toBe(1);
  await expect(page.locator("[data-skeleton-tile]").first()).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
  answer();
  await firstPageShown(page);
});

test("a member's words cannot break out of the page's own data", async ({ memberPage: page }) => {
  const body = await (await page.goto(MEMBER_PATHS.feed))!.text();
  expect(body).not.toContain(NOTE_WITH_A_SCRIPT);
  await live(page);
  // A script that did get in would be stopped by the policy, and the policy's report would fail this test as well.
  expect(await page.evaluate(() => "slippedIn" in window)).toBe(false);
  await tiles(page).nth(1).click();
  await openDetails(page);
  // In the viewer's caption, and in the details over it.
  await expect(page.getByText(NOTE_WITH_A_SCRIPT)).toHaveCount(2);
});
