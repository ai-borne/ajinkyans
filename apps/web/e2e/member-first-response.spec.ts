import type { Page } from "@playwright/test";
import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { UNLUCKY_EMAIL, WAITING_EMAIL } from "./fake-accounts.ts";
import { FEED_PHOTOS, MEMBER, NOTE_WITH_A_SCRIPT } from "./fake-data.ts";
import { expect, feedReads, live, tab, test, tiles } from "./member.ts";

// The Feed and a Batch page in the real build, opened by their address: the photographs are in the server's own answer, so
// they are on the page before any script has run, and only for a member who may see them.

const BATCH = `/batch/${MEMBER.passout_year}`;
const BATCH_COUNT = FEED_PHOTOS.filter((row) => row.batch_year === MEMBER.passout_year).length;
const SCREENS = [
  { path: MEMBER_PATHS.feed, title: copy.nav.feed, count: PHOTO_PAGE_SIZE },
  { path: BATCH, title: copy.batch.title(MEMBER.passout_year), count: BATCH_COUNT },
] as const;

const PICTURES = "**/photos/*/image/*";
const FONTS = "**/fonts/*";

/** Holds every answer from these addresses back until it is let go. */
async function hold(page: Page, address: string): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(address, async (route) => {
    await held;
    await route.fallback();
  });
  return release;
}

/** Gives the page a wider letter than any phone's own to show until the app's font is here, the hardest case for its layout. */
async function wideLetters(page: Page): Promise<void> {
  await page.route("**/*.css", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll(/Segoe UI/g, "Verdana") });
  });
}

const places = (page: Page) =>
  tiles(page).evaluateAll((all) =>
    all.map((tile) => {
      const { x, y, width, height } = tile.getBoundingClientRect();
      return [x, y + window.scrollY, width, height].map((value) => Math.round(value * 10) / 10);
    }),
  );

test.describe("with scripts off", () => {
  test.use({ javaScriptEnabled: false });

  for (const { path, title, count } of SCREENS) {
    test(`${path} still holds its photographs, in the grid and in sight`, async ({ memberPage: page }) => {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(tiles(page)).toHaveCount(count);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText([title]);
      await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
      for (const tile of [tiles(page).first(), tiles(page).last()]) {
        await expect(tile).toBeVisible();
        await expect(tile.getByRole("img")).toHaveCSS("opacity", "1");
      }
    });
  }
});

for (const { path, title, count } of SCREENS) {
  test(`${path} asks the database for its photographs once, on the server, beside the member's own facts`, async ({ memberPage: page }) => {
    const reads = feedReads(page);
    const troubles: string[] = [];
    page.on("pageerror", (error) => troubles.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("ERR_FAILED")) troubles.push(message.text());
    });
    const response = (await page.goto(path))!;
    const timing = (await response.headerValue("server-timing")) ?? "";
    expect(timing.match(/rpc-feed_photos;/g)).toHaveLength(1);
    expect(timing.match(/rpc-viewer_context;/g)).toHaveLength(1);
    expect(timing).not.toMatch(/x\d/);
    expect(await response.headerValue("cache-control")).toContain("no-store");
    await live(page);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveTitle(new RegExp(title));
    await expect(tiles(page)).toHaveCount(count);
    expect(reads).toEqual([]);
    // React says so when what it draws is not what the server sent.
    expect(troubles).toEqual([]);
  });
}

test("the squares are three, four or five across by the width, equal, and stay where they are as the pictures arrive", async ({ memberPage: page }) => {
  const release = await hold(page, PICTURES);
  await page.goto(MEMBER_PATHS.feed);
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
  expect(await places(page)).toEqual(before);
});

// Where the title and the first square (a soft shape or a photograph) stood in every frame since the page, or the tap, began.
async function watchPlaces(page: Page) {
  await page.addInitScript(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    const top = (element: Element | null) => (element ? Math.round((element.getBoundingClientRect().top + window.scrollY) * 10) / 10 : null);
    const look = () => {
      const square = top(document.querySelector("[data-skeleton-tile], button[data-photo-id]"));
      if (square !== null) {
        const now = `title ${top(document.querySelector("h1"))}, squares ${square}, ${document.querySelector("nav[aria-label]") ? "tabs" : "no tabs"}`;
        if (seen.at(-1) !== now) seen.push(now);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return {
    seen: () => page.evaluate(() => (window as unknown as { seen: string[] }).seen),
    startAgain: () => page.evaluate(() => void ((window as unknown as { seen: string[] }).seen.length = 0)),
  };
}

for (const { path, count } of SCREENS) {
  test(`nothing moves while ${path} loads, from the first frame to the app's font and the last picture`, async ({ memberPage: page }) => {
    const { seen } = await watchPlaces(page);
    await wideLetters(page);
    const [showFont, showPictures] = [await hold(page, FONTS), await hold(page, PICTURES)];
    await page.goto(path, { waitUntil: "commit" });
    await live(page);
    expect(await seen()).toHaveLength(1);
    showFont();
    await expect.poll(() => page.evaluate(() => [...document.fonts].some((font) => font.status === "loaded"))).toBe(true);
    showPictures();
    await expect(tiles(page)).toHaveCount(count);
    await page.waitForLoadState("networkidle");
    expect(await seen()).toHaveLength(1);
  });
}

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
  await page.route("**/rpc/feed_photos", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.fallback();
  });
  await startAgain();
  await tab(page, copy.nav.batch).click();
  await expect(tiles(page)).toHaveCount(BATCH_COUNT);
  await page.waitForLoadState("networkidle");
  expect(reads).toHaveLength(1);
  for (const timing of await Promise.all(answers)) expect(timing).not.toContain("rpc-feed_photos");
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
  await expect(tiles(page)).toHaveCount(PHOTO_PAGE_SIZE);
});

test("Back to the Feed much later shows what the database says now, and not the photographs the page came with", async ({ memberPage: page }) => {
  await page.clock.install();
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await tab(page, copy.nav.settings).click();
  await expect(tiles(page)).toHaveCount(0);
  await page.clock.fastForward("10:00");
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/rpc/feed_photos", async (route) => {
    await held;
    await route.fallback();
  });
  const reads = feedReads(page);
  await page.goBack();
  await expect.poll(() => reads.length).toBe(1);
  await expect(page.locator("[data-skeleton-tile]").first()).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
  answer();
  await expect(tiles(page)).toHaveCount(PHOTO_PAGE_SIZE);
});

test("a member's words cannot break out of the page's own data", async ({ memberPage: page }) => {
  const body = await (await page.goto(MEMBER_PATHS.feed))!.text();
  expect(body).not.toContain(NOTE_WITH_A_SCRIPT);
  await live(page);
  // A script that did get in would be stopped by the policy, and the policy's report would fail this test as well.
  expect(await page.evaluate(() => "slippedIn" in window)).toBe(false);
  await tiles(page).nth(1).click();
  await page.getByRole("button", { name: copy.photo.details }).click();
  await expect(page.getByText(NOTE_WITH_A_SCRIPT)).toBeVisible();
});

test.describe("a first read that fails", () => {
  test.use({ signedInAs: UNLUCKY_EMAIL });

  test("leaves the photographs to the browser, as before", async ({ memberPage: page }) => {
    const reads = feedReads(page);
    const response = (await page.goto(MEMBER_PATHS.feed))!;
    expect(response.status()).toBe(200);
    expect(await response.headerValue("server-timing")).toContain("rpc-feed_photos");
    await expect(tiles(page)).toHaveCount(PHOTO_PAGE_SIZE);
    expect(reads).toHaveLength(1);
  });
});

test.describe("a member who may not see photographs yet", () => {
  test.use({ signedInAs: WAITING_EMAIL });

  test("gets no photograph in any answer, though the made-up database would hand them over", async ({ memberPage: page }) => {
    const reads = feedReads(page);
    for (const path of [MEMBER_PATHS.feed, BATCH]) {
      const straight = await page.request.get(path, { maxRedirects: 0, headers: { "sec-fetch-dest": "document" } });
      const bodies = [await straight.text(), await (await page.goto(path))!.text()];
      for (const body of bodies) {
        for (const { id, uploader_id: uploader } of FEED_PHOTOS) {
          expect(body, path).not.toContain(id);
          expect(body, path).not.toContain(uploader);
        }
      }
      await expect(tiles(page)).toHaveCount(0);
    }
    expect(reads).toEqual([]);
  });
});

test("a signed-out visitor to a batch's address costs the database no photographs", async ({ request }) => {
  const response = await request.get(BATCH, { headers: { "sec-fetch-dest": "document" } });
  expect(response.status()).toBe(200);
  expect(response.headers()["server-timing"]).not.toContain("rpc-feed_photos");
  expect(await response.text()).toContain(copy.batch.signIn);
});
