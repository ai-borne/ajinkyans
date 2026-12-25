import type { BrowserContext, Page } from "@playwright/test";
import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { SHARE_COOKIE } from "../lib/family-cookie.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_LAYOUTS, type PhotoLayout } from "../lib/photo-layout.ts";
import { PHOTO_LAYOUT_COOKIE } from "../lib/photo-layout-cookie.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { EMPTY_BATCH, FEED_PHOTOS, MEMBER } from "./fake-data.ts";
import { FAMILY_POSTS } from "./fake-posts.ts";
import { FAMILY_HASH } from "./fake-screens.ts";
import { expect, live, readOn, tab, test, tiles } from "./member.ts";
import { hold, PICTURES } from "./still.ts";

// Photographs as a grid or one at a time, in the real build: the choice is drawn by the server, kept from screen to screen and
// from visit to visit, changed without losing the member's place, and read on without a tap.

const remember = (context: BrowserContext, baseURL: string, value: string) => context.addCookies([{ name: PHOTO_LAYOUT_COOKIE, value, url: baseURL }]);
const radio = (page: Page, layout: PhotoLayout) => page.getByRole("radio", { name: copy.archive.layouts[layout], exact: true });
/** The radio itself is unseen: a member presses the words around it. */
const choose = (page: Page, layout: PhotoLayout) => page.locator("label", { has: radio(page, layout) }).click();
const loadMore = (page: Page) => page.getByRole("button", { name: copy.archive.loadMore });
const grid = (page: Page) => page.locator("ul.photo-grid");
const column = (page: Page) => page.locator("ul.photo-column");
const photograph = (page: Page, id: string) => page.locator(`button[data-photo-id="${id}"]`);
const scrollTo = (page: Page, top: number) => page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);

async function openFeed(page: Page) {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
}

/** Where a photograph and the row of buttons over it are on the screen. */
const standing = (page: Page, id: string) =>
  page.evaluate(
    ([id, bar]) => {
      const { top, bottom } = document.querySelector(`button[data-photo-id="${id}"]`)!.getBoundingClientRect();
      return { top, bottom, line: document.querySelector(`[${bar}]`)!.getBoundingClientRect().bottom, screen: window.innerHeight };
    },
    [id, PHOTO_BAR] as const,
  );

test.describe("with scripts off", () => {
  test.use({ javaScriptEnabled: false });

  for (const path of [MEMBER_PATHS.feed, `/batch/${MEMBER.passout_year}`]) {
    test(`${path} comes from the server in the layout the member chose, so the other never flashes`, async ({ memberPage: page, baseURL }) => {
      await remember(page.context(), baseURL!, "single");
      await page.goto(path);
      await expect(column(page)).toBeVisible();
      await expect(grid(page)).toHaveCount(0);
      await expect(radio(page, "single")).toBeChecked();
    });
  }

  test("a cookie that says anything else is the grid, and is never written into the page", async ({ memberPage: page, baseURL }) => {
    const nonsense = "single%22%3E%3Cimg%20src=x%3E";
    await remember(page.context(), baseURL!, nonsense);
    const body = await (await page.goto(MEMBER_PATHS.feed))!.text();
    await expect(grid(page)).toBeVisible();
    await expect(column(page)).toHaveCount(0);
    expect(body).not.toContain("img src=x");
    expect(body).not.toContain(nonsense);
  });
});

test("Single shows every photograph whole, in a box of its own shape that is there before the picture is", async ({ memberPage: page, baseURL }) => {
  await remember(page.context(), baseURL!, "single");
  const release = await hold(page, PICTURES);
  await openFeed(page);
  const boxes = () => tiles(page).evaluateAll((all) => all.slice(0, 6).map((one) => {
    const { top, width, height } = one.getBoundingClientRect();
    return { top: Math.round(top + window.scrollY), width: Math.round(width), height: Math.round(height) };
  }));
  const before = await boxes();
  release();
  await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
  expect(await boxes()).toEqual(before);
  const { width: screenWidth, height: screenHeight } = page.viewportSize()!;
  for (const [index, box] of before.entries()) {
    const { width, height } = FEED_PHOTOS[index]!;
    expect(box.height).toBeLessThanOrEqual(Math.ceil(screenHeight * 0.8));
    // Its own shape, unless it would be taller than the screen has room for.
    if (width && height && box.height < Math.floor(screenHeight * 0.8)) expect(Math.abs(box.height - (box.width * height) / width)).toBeLessThanOrEqual(1);
    await expect(tiles(page).nth(index).getByRole("img")).toHaveCSS("object-fit", "contain");
    if (screenWidth < 640) expect(box.width).toBe(screenWidth);
  }
});

test("Like under a photograph answers at once, says its count, and moves nothing", async ({ memberPage: page, baseURL }) => {
  await remember(page.context(), baseURL!, "single");
  await openFeed(page);
  const { id, like_count: count } = FEED_PHOTOS[2]!;
  const card = page.getByRole("listitem").filter({ has: photograph(page, id) });
  const like = card.getByRole("button", { name: copy.likes.likeWithCount(count), exact: true });
  await expect(like).toHaveAttribute("aria-pressed", "false");
  const box = await like.boundingBox();
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(48);
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/photo_likes") && response.request().method() === "POST");
  await like.click();
  const liked = card.getByRole("button", { name: copy.likes.likeWithCount(count + 1), exact: true });
  await expect(liked).toHaveAttribute("aria-pressed", "true");
  expect((await saved).status()).toBe(201);
  await expect(liked).toBeVisible();
  expect((await liked.boundingBox())!.height).toBe(box!.height);
  // The member's own held photograph has nothing to like or share.
  await expect(page.getByRole("listitem").first().getByRole("group", { name: copy.likes.actions })).toHaveCount(0);
});

test("changing the layout keeps the photograph the member was at, there and back", async ({ memberPage: page }) => {
  await openFeed(page);
  await scrollTo(page, 500);
  const at = await page.evaluate((bar) => {
    const line = document.querySelector(`[${bar}]`)!.getBoundingClientRect().bottom;
    const photographs = [...document.querySelectorAll<HTMLElement>("button[data-photo-id]")];
    return photographs.find((one) => { const { top, bottom } = one.getBoundingClientRect(); return (top + bottom) / 2 >= line; })!.dataset.photoId!;
  }, PHOTO_BAR);
  expect(at).not.toBe(FEED_PHOTOS[0]!.id);

  for (const layout of ["single", "grid"] as const) {
    await choose(page, layout);
    await expect(layout === "single" ? column(page) : grid(page)).toBeVisible();
    const { top, bottom, line, screen } = await standing(page, at);
    expect(top, layout).toBeGreaterThanOrEqual(line - 1);
    expect(top, layout).toBeLessThan(screen);
    expect(bottom, layout).toBeGreaterThan(line);
  }
});

test("the arrow keys change the layout, and the focus stays on the switch", async ({ memberPage: page }) => {
  await openFeed(page);
  await radio(page, "grid").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "single")).toBeChecked();
  await expect(radio(page, "single")).toBeFocused();
  await expect(column(page)).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(radio(page, "grid")).toBeChecked();
  await expect(grid(page)).toBeVisible();
});

test("a photograph reached by the keyboard is never under the row of buttons", async ({ memberPage: page }) => {
  await openFeed(page);
  await readOn(page, FEED_PHOTOS.length);
  await scrollTo(page, 600);
  const above = await page.evaluate(() => {
    const hidden = [...document.querySelectorAll<HTMLElement>("button[data-photo-id]")].filter((one) => one.getBoundingClientRect().bottom < 0).at(-1)!;
    hidden.focus();
    return hidden.dataset.photoId!;
  });
  // Safari's engine moves the page just after the focus moves, not with it, so this is about where the photograph comes to rest.
  await expect
    .poll(async () => {
      const { top, line, screen } = await standing(page, above);
      return top >= line - 1 && top < screen;
    })
    .toBe(true);
});

test("the choice goes along to the next screen and is there after a reload", async ({ memberPage: page }) => {
  await openFeed(page);
  await choose(page, "single");
  await tab(page, copy.nav.me).click();
  await expect(page.getByRole("heading", { level: 1, name: copy.profile.meTitle })).toBeVisible();
  await expect(column(page)).toBeVisible();
  await page.reload();
  await expect(column(page)).toBeVisible();
  await expect(grid(page)).toHaveCount(0);
  const kept = (await page.context().cookies()).find(({ name }) => name === PHOTO_LAYOUT_COOKIE)!;
  expect(kept).toMatchObject({ value: "single", sameSite: "Lax", path: "/" });
});

for (const layout of PHOTO_LAYOUTS) {
  test.describe(`in the ${layout} layout`, () => {
    test.beforeEach(({ memberPage: page, baseURL }) => remember(page.context(), baseURL!, layout));

    test("more photographs come as the member reads on, without a tap, until there are none", async ({ memberPage: page }) => {
      await openFeed(page);
      await readOn(page, FEED_PHOTOS.length);
      await expect(loadMore(page)).toHaveCount(0);
      const ids = await tiles(page).evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.photoId));
      expect(ids).toEqual(FEED_PHOTOS.map(({ id }) => id));
    });

    test("a member at the very end is not moved when more photographs are asked for, or when they come", async ({ memberPage: page }) => {
      const release = await hold(page, `**${FEED_PATH}?*`);
      await openFeed(page);
      const onTheWay = page.getByRole("status").filter({ hasText: copy.archive.loading });
      const place = () => page.evaluate(() => ({ at: window.scrollY, room: document.documentElement.scrollHeight - window.innerHeight }));
      const toTheEnd = () => scrollTo(page, 1_000_000).then(place);
      // Exactly where they were, unless the page as it now stands ends sooner.
      const expectStill = async (before: { at: number }) => {
        const { at, room } = await place();
        expect(at).toBe(Math.min(before.at, room));
      };

      const asking = await toTheEnd();
      await expect(onTheWay).toBeVisible();
      await expectStill(asking);

      const waiting = await toTheEnd();
      release();
      await expect(photograph(page, FEED_PHOTOS[PHOTO_PAGE_SIZE]!.id)).toBeAttached();
      await expect(onTheWay).toHaveCount(0);
      await expectStill(waiting);
    });

    test("the last photograph and its buttons come clear of the Add button", async ({ memberPage: page }) => {
      await openFeed(page);
      await readOn(page, FEED_PHOTOS.length);
      await scrollTo(page, 1_000_000);
      const add = (await page.getByRole("link", { name: copy.profile.addPhotograph }).boundingBox())!;
      const last = (await page.getByRole("listitem").filter({ has: tiles(page) }).last().boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(add.y);
    });

    test("a family visitor sees no member's name and no Like, Share or Report", async ({ memberPage: page, baseURL }) => {
      await page.context().clearCookies();
      await remember(page.context(), baseURL!, layout);
      await page.context().addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL! }]);
      await page.goto("/shared");
      await expect(tiles(page)).toHaveCount(FAMILY_POSTS.length);
      await expect(layout === "single" ? column(page) : grid(page)).toBeVisible();
      const list = page.locator("ul", { has: tiles(page) });
      await expect(list).not.toContainText(/Made Up|1204|1188/);
      for (const name of [copy.likes.like, copy.share.open, copy.report.open]) await expect(page.getByRole("button", { name })).toHaveCount(0);
      await expect(page.getByRole("group", { name: copy.likes.actions })).toHaveCount(0);
    });
  });
}

test.describe("on a screen so tall that a whole page of photographs leaves the end in sight", () => {
  test.use({ viewport: { width: 1200, height: 2400 } });

  test("the rest comes by itself, though the member has nothing to scroll", async ({ memberPage: page }) => {
    await openFeed(page);
    await expect(tiles(page)).toHaveCount(FEED_PHOTOS.length);
    await expect(loadMore(page)).toHaveCount(0);
  });
});

test("a next page that fails leaves the photographs where they are, says so, and comes with the button", async ({ memberPage: page }) => {
  let broken = true;
  await page.route(`**${FEED_PATH}**`, (route) => (broken ? route.abort() : route.fallback()));
  await openFeed(page);
  await scrollTo(page, 1_000_000);
  await expect(page.getByRole("alert").filter({ hasText: copy.archive.loadMoreFailed })).toBeVisible({ timeout: 20_000 });
  await expect(tiles(page)).toHaveCount(PHOTO_PAGE_SIZE);
  broken = false;
  await loadMore(page).click();
  await expect(tiles(page)).toHaveCount(FEED_PHOTOS.length);
  await expect(page.getByText(copy.archive.loadMoreFailed)).toHaveCount(0);
});

test("a batch with no photographs invites the first, for that batch, and has no layout to choose", async ({ memberPage: page }) => {
  await page.goto(`/batch/${EMPTY_BATCH}`);
  await expect(page.getByText(copy.archive.batchInvite(EMPTY_BATCH))).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: copy.profile.addPhotograph })).toHaveAttribute("href", new RegExp(`batch=${EMPTY_BATCH}`));
});

test("filters that match nothing are cleared from where the photographs would be", async ({ memberPage: page }) => {
  await openFeed(page);
  await page.getByRole("button", { name: copy.archive.filter }).click();
  const sheet = page.getByRole("dialog", { name: copy.archive.filtersTitle });
  await sheet.getByRole("combobox", { name: copy.archive.house }).selectOption({ index: 1 });
  await expect(page.getByText(copy.archive.empty)).toBeAttached();
  await sheet.getByRole("button", { name: copy.archive.showPhotographs }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: copy.archive.clearFilters }).click();
  await expect(tiles(page).first()).toBeVisible();
});

test("a sheet opened from the row of buttons, part-way down, lies over the tab bar and the Add button", async ({ memberPage: page }) => {
  await openFeed(page);
  await scrollTo(page, 600);
  await expect(page.locator(`[${PHOTO_BAR}]`)).toBeInViewport();
  await page.getByRole("button", { name: copy.archive.filter }).click();
  const sheet = page.getByRole("dialog", { name: copy.archive.filtersTitle });
  const show = sheet.getByRole("button", { name: copy.archive.showPhotographs });
  await expect(show).toBeVisible();
  await expect
    .poll(() => show.evaluate((button) => {
      const { left, top, width, height } = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    }))
    .toBe(true);
  await show.click();
  await expect(sheet).toBeHidden();
});
