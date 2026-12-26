import type { Page } from "@playwright/test";
import { PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { TOP_BAR_HEIGHT } from "../lib/top-bar-room.ts";
import { EMPTY_BATCH, MEMBER } from "./fake-data.ts";
import { expect, live, scrollUpTo, showAs, test, tiles } from "./member.ts";

// The photographs' own buttons in the app's top bar, in the real build: compact, out of the way while a member reads on, and with
// nothing between the bar and the first photograph.

const bar = (page: Page) => page.locator(`[${PHOTO_BAR}]`);
const tools = (page: Page) => page.getByRole("group", { name: copy.archive.tools });
const chips = (page: Page) => page.getByRole("list", { name: copy.archive.filtersOn });
const HOUSE = PHOTO_HOUSES[0]!;
const BATCH = `/batch/${MEMBER.passout_year}`;
/** Turns the wheel, or drags a finger, as a member would. */
const scrollBy = (page: Page, distance: number) => page.evaluate((top) => window.scrollBy({ top, behavior: "instant" }), distance);
const bottomOf = (page: Page) => bar(page).evaluate((element) => element.getBoundingClientRect().bottom);

async function open(page: Page, path: string) {
  await page.goto(path);
  await live(page);
  // Its buttons work a moment before the bar follows the page. It tells the page its height as it begins to (view-models/use-top-bar.ts),
  // and a scroll that came sooner would pass it by.
  await page.waitForFunction((height) => document.documentElement.style.getPropertyValue(height) !== "", TOP_BAR_HEIGHT);
}

for (const [path, count] of [[MEMBER_PATHS.feed, 3], [BATCH, 3], [MEMBER_PATHS.me, 2]] as const) {
  test(`${path} starts with a photograph, right under a bar that holds its ${count} buttons in one line`, async ({ memberPage: page }) => {
    await open(page, path);
    const [first, header] = [(await tiles(page).first().boundingBox())!, (await bar(page).boundingBox())!];
    const gap = first.y - (header.y + header.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(page.viewportSize()!.width < 768 ? 1 : 16);
    // One line of buttons and no more.
    expect(header.height).toBeLessThan(80);
    await expect(page.getByRole("main").getByRole("group", { name: copy.archive.tools })).toHaveCount(0);
    const buttons = tools(page).getByRole("button");
    await expect(buttons).toHaveCount(count);
    for (const { width, height } of await buttons.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(48);
    }
  });
}

test("the bar goes as a member reads down, comes back when they scroll up, and is there for the keyboard", async ({ memberPage: page }) => {
  await open(page, MEMBER_PATHS.feed);
  await scrollBy(page, 700);
  await expect.poll(() => bottomOf(page)).toBeLessThanOrEqual(0);
  await scrollBy(page, -60);
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  await scrollBy(page, 400);
  await expect.poll(() => bottomOf(page)).toBeLessThanOrEqual(0);
  // From the first photograph, one step back is the bar's own last link.
  await page.keyboard.press("Tab");
  await showAs(page, "single").focus();
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
});

test("the bar stays while the layout is changed, so it can be changed straight back", async ({ memberPage: page }) => {
  await open(page, MEMBER_PATHS.feed);
  await scrollUpTo(page, 600);
  for (const layout of ["single", "grid", "single"] as const) await showAs(page, layout).click();
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
});

test("the bar slides, unless the member asked for less movement", async ({ memberPage: page }) => {
  await open(page, MEMBER_PATHS.feed);
  await expect(bar(page)).toHaveCSS("transition-property", "translate");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(bar(page)).not.toHaveCSS("transition-property", "translate");
});

test("filters that are on show a dot and a row of words, and each goes with a tap", async ({ memberPage: page }) => {
  await open(page, MEMBER_PATHS.feed);
  await expect(chips(page)).toHaveCount(0);
  await expect(page.locator("[data-filter-dot]")).toHaveCount(0);
  await page.getByRole("button", { name: copy.archive.filter, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: copy.archive.filtersTitle });
  await sheet.getByRole("combobox", { name: copy.archive.house }).selectOption(HOUSE.value);
  await sheet.getByRole("button", { name: copy.archive.showPhotographs }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("[data-filter-dot]")).toBeVisible();
  await expect(tools(page).getByRole("button", { name: copy.archive.filterActive(1) })).toBeVisible();
  const chip = chips(page).getByRole("button", { name: copy.archive.removeFilter(HOUSE.label) });
  const box = (await chip.boundingBox())!;
  expect(box.y - (await bottomOf(page)), "right under the bar, though nothing matches").toBeLessThanOrEqual(16);
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
  await chip.click();
  await expect(chips(page)).toHaveCount(0);
  await expect(page.locator("[data-filter-dot]")).toHaveCount(0);
  await expect(tiles(page).first()).toBeVisible();
});

test("a Batch page says its year in the bar, and a batch with nothing in it has no buttons there", async ({ memberPage: page }) => {
  await open(page, BATCH);
  await expect(page.getByRole("banner").getByText(copy.batch.title(MEMBER.passout_year))).toBeVisible();
  await open(page, `/batch/${EMPTY_BATCH}`);
  await expect(page.getByRole("banner").getByText(copy.batch.title(EMPTY_BATCH))).toBeVisible();
  await expect(tools(page)).toHaveCount(0);
});

test("Settings has no such buttons, and its header goes by with the page", async ({ memberPage: page }) => {
  await open(page, MEMBER_PATHS.settings);
  await expect(tools(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCSS("position", "static");
});
