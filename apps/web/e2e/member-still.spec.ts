import type { Page } from "@playwright/test";
import { FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { FEED_PHOTOS, MEMBER } from "./fake-data.ts";
import { expect, live, tab, test, tiles } from "./member.ts";
import { FONTS, PICTURES, hold, standInLetters, watchPlaces } from "./still.ts";

// While a screen of photographs opens, nothing on it moves: not when the page takes its outline's place, not when the
// photographs come, and not when the app's own letters do.

// Wider than any phone's own letters, the hardest case. Me's title is too long for that: it would take two lines on the
// smallest phone. So Me gets letters as wide as a phone's own, which are no wider than the app's.
const WIDE = "Verdana";
const LIKE_A_PHONE = "Arial";

const SCREENS = [
  { path: MEMBER_PATHS.feed, label: copy.nav.feed, standIn: WIDE },
  { path: `/batch/${MEMBER.passout_year}`, label: copy.nav.batch, standIn: WIDE },
  { path: MEMBER_PATHS.me, label: copy.nav.me, standIn: LIKE_A_PHONE },
] as const;

/** Every page of photographs the browser asks for takes long enough for each step (outline, page, photographs) to be on screen. */
async function slowDatabase(page: Page): Promise<void> {
  await page.route(`**${FEED_PATH}**`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.fallback();
  });
}

for (const { path, label, standIn } of SCREENS) {
  test(`nothing moves while ${path} loads, from the first frame to the app's font and the last picture`, async ({ memberPage: page }) => {
    const { seen } = await watchPlaces(page);
    await standInLetters(page, standIn);
    await slowDatabase(page);
    const [showFont, showPictures] = [await hold(page, FONTS), await hold(page, PICTURES)];
    await page.goto(path, { waitUntil: "commit" });
    await expect(tiles(page).first()).toBeAttached();
    await live(page);
    expect(await seen()).toHaveLength(1);
    showFont();
    await expect.poll(() => page.evaluate(() => [...document.fonts].some((font) => font.status === "loaded"))).toBe(true);
    showPictures();
    await page.waitForLoadState("networkidle");
    expect(await seen()).toHaveLength(1);
  });

  test(`nothing moves after a tap on ${label}`, async ({ memberPage: page }) => {
    const { seen, startAgain } = await watchPlaces(page);
    await slowDatabase(page);
    await page.goto(MEMBER_PATHS.settings);
    await live(page);
    await page.waitForLoadState("networkidle");
    await startAgain();
    await tab(page, label).click();
    await expect(tiles(page).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await seen()).toHaveLength(1);
  });
}

test("a photograph's own page puts the picture where its outline said it would be", async ({ memberPage: page }) => {
  const { seen } = await watchPlaces(page, "[data-skeleton-line], main img");
  await page.goto(`/photo/${FEED_PHOTOS[1]!.id}`);
  await expect(page.getByRole("heading", { name: copy.photo.details })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await seen()).toHaveLength(1);
});
