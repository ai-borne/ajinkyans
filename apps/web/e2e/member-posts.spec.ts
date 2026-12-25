import type { BrowserContext, Page } from "@playwright/test";
import { FEED_PARAMS, FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { SHARE_COOKIE } from "../lib/family-cookie.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_LAYOUT_COOKIE } from "../lib/photo-layout-cookie.ts";
import { accessibilityProblems } from "./axe.ts";
import { FEED_PHOTOS, MEMBER } from "./fake-data.ts";
import { FEED_POSTS, TOGETHER_CAPTION, TOGETHER_COUNT, TOGETHER_COVER, TOGETHER_IDS } from "./fake-posts.ts";
import { FAMILY_HASH } from "./fake-screens.ts";
import { expect, live, test, tiles } from "./member.ts";
import { onPhoto, openDetails, touch, viewerOf } from "./viewer.ts";

// One upload is one post, in the real build: one square in the grid with its count, and one card to swipe through, with its
// caption said once, on every screen that lists photographs.

const TOGETHER = FEED_POSTS.find(({ photo_count }) => photo_count > 1)!;
const single = (context: BrowserContext, baseURL: string) => context.addCookies([{ name: PHOTO_LAYOUT_COOKIE, value: "single", url: baseURL }]);
const family = (context: BrowserContext, baseURL: string) => context.addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL }]);
const photograph = (page: Page, id: string) => page.locator(`button[data-photo-id="${id}"]`);
const card = (page: Page) => page.getByRole("listitem").filter({ has: photograph(page, TOGETHER_COVER.id) });
const place = (page: Page, at: number) => card(page).getByText(copy.post.place(at, TOGETHER_COUNT), { exact: true });

/** As a finger leaves it: moved along by this much, and then the browser settles on one photograph. It never passes one by. */
const swipe = (page: Page, by: number) =>
  card(page).locator(".post-track").evaluate((track, by) => track.scrollBy({ left: track.clientWidth * by, behavior: "instant" }), by);

const postReads = (page: Page) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === FEED_PATH && searchParams.has(FEED_PARAMS.postId)) reads.push(searchParams.get(FEED_PARAMS.postId)!);
  });
  return reads;
};

for (const path of [MEMBER_PATHS.feed, `/batch/${MEMBER.passout_year}`, MEMBER_PATHS.me]) {
  test(`${path} shows a post as one square with its count, and as one card with its caption once`, async ({ memberPage: page }) => {
    await page.goto(path);
    await live(page);
    await expect(photograph(page, TOGETHER_COVER.id)).toHaveAccessibleName(new RegExp(copy.post.photographs(TOGETHER_COUNT)));
    await expect(page.locator("[data-stack-badge]")).toHaveText([String(TOGETHER_COUNT)]);
    for (const id of TOGETHER_IDS.slice(1)) await expect(photograph(page, id)).toHaveCount(0);
    await page.locator("label", { has: page.getByRole("radio", { name: copy.archive.layouts.single, exact: true }) }).click();
    await expect(page.getByText(TOGETHER_CAPTION, { exact: true })).toHaveCount(1);
    await expect(place(page, 1)).toBeVisible();
  });
}

test("a swipe goes through the post and stays in it: the count, the dots and the Like follow, and nothing around it moves", async ({ memberPage: page, baseURL }) => {
  await single(page.context(), baseURL!);
  const reads = postReads(page);
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await card(page).scrollIntoViewIfNeeded();
  const height = (await card(page).boundingBox())!.height;
  expect(reads).toEqual([]);
  // Every dot is there to see, unlike the unpainted row it sits in, and the current one is told from the rest.
  const paint = (parts: Element[]) => parts.map((part) => getComputedStyle(part).backgroundColor);
  const colours = await card(page).locator("[data-post-dots] > *").evaluateAll(paint);
  const [unpainted] = await card(page).locator("[data-post-dots]").evaluateAll(paint);
  expect(colours).not.toContain(unpainted);
  expect(new Set(colours).size).toBe(2);
  const likeOf = (count: number) => card(page).getByRole("button", { name: copy.likes.likeWithCount(count), exact: true });
  for (let at = 1; at <= TOGETHER_COUNT; at += 1) {
    await expect(place(page, at)).toBeVisible();
    await expect(card(page).locator("[data-post-dots] > *")).toHaveCount(TOGETHER_COUNT);
    await expect(card(page).locator("[data-post-dots] > [data-on]")).toHaveCount(1);
    await expect(likeOf(at === 1 ? TOGETHER_COVER.like_count : 48 + at)).toBeVisible();
    expect((await card(page).boundingBox())!.height).toBe(height);
    if (at === 2) expect(await accessibilityProblems(page)).toEqual([]);
    if (at < TOGETHER_COUNT) await swipe(page, 1);
  }
  // Past the last there is nothing, and the next post has not moved.
  await swipe(page, 1);
  await expect(place(page, TOGETHER_COUNT)).toBeVisible();
  expect(new Set(reads)).toEqual(new Set([TOGETHER.id]));
  expect(reads).toHaveLength(1);
  // A swipe that is let go half-way comes to rest on one photograph.
  await swipe(page, -0.7);
  await expect
    .poll(() => card(page).locator(".post-track").evaluate((track) => (track.scrollLeft / track.clientWidth) % 1))
    .toBeCloseTo(0, 1);
});

test("the viewer goes through every photograph of the post before the next post, and the focus comes back to its square", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await photograph(page, TOGETHER_COVER.id).click();
  const viewer = viewerOf(page);
  // Nobody swipes on before the next photograph is there beside this one.
  const ready = () => expect(viewer.locator("[data-viewer-photo]")).toHaveCount(3);
  const { width, height } = page.viewportSize()!;
  const swipeTo = async (from: number, to: number) => {
    await ready();
    await touch(page, [from, (from + to) / 2, to].map((at) => [{ x: width * at, y: height / 2 }]));
  };
  for (const id of [...TOGETHER_IDS, FEED_PHOTOS[7]!.id]) {
    await onPhoto(page, id);
    if (id !== FEED_PHOTOS[7]!.id) await swipeTo(0.8, 0.3);
  }
  await swipeTo(0.3, 0.8);
  await onPhoto(page, TOGETHER_IDS.at(-1)!);
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(photograph(page, TOGETHER_COVER.id)).toBeFocused();
});

test("changing the layout from inside a post keeps the member at that post", async ({ memberPage: page, baseURL }) => {
  await single(page.context(), baseURL!);
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  // The post's photographs just under the row of buttons, with the third one on the screen.
  await card(page).locator(".post-track").evaluate((track) => window.scrollBy({ top: track.getBoundingClientRect().top - 160, behavior: "instant" }));
  for (const at of [2, 3]) {
    await swipe(page, 1);
    await expect(place(page, at)).toBeVisible();
  }
  await page.locator("label", { has: page.getByRole("radio", { name: copy.archive.layouts.grid, exact: true }) }).click();
  await expect(page.locator("ul.photo-grid")).toBeVisible();
  await expect(photograph(page, TOGETHER_COVER.id)).toBeInViewport();
});

test("a member can remove their own post, after being asked once, and only their own", async ({ memberPage: page }) => {
  const removals: string[] = [];
  await page.route("**/api/v1/posts/*/delete", (route) => {
    removals.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  const details = page.getByRole("dialog", { name: copy.photo.details });
  const remove = details.getByRole("button", { name: copy.post.remove, exact: true });
  await tiles(page).nth(1).click();
  await openDetails(page);
  await expect(remove).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await photograph(page, TOGETHER_COVER.id).click();
  await onPhoto(page, TOGETHER_COVER.id);
  await openDetails(page);
  await remove.click();
  await expect(details.getByText(copy.post.removeAsk(TOGETHER_COUNT))).toBeVisible();
  expect(removals).toEqual([]);
  await details.getByRole("button", { name: copy.review.removeYes }).click();
  await expect(photograph(page, TOGETHER_COVER.id)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The viewer and its details went away together, and the Feed left behind them scrolls.
  await expect(page.locator("body")).toHaveCSS("overflow-y", "visible");
  expect(removals).toEqual([`/api/v1/posts/${TOGETHER.id}/delete`]);
});

for (const layout of ["grid", "single"] as const) {
  test(`a family visitor goes through a post in the ${layout} layout with no name, Like, Share or tagged names anywhere`, async ({ memberPage: page, baseURL }) => {
    await page.context().clearCookies();
    await family(page.context(), baseURL!);
    if (layout === "single") await single(page.context(), baseURL!);
    await page.goto("/shared");
    await live(page);
    const nothingSaid = async () => {
      await expect(page.locator("ul", { has: tiles(page) })).not.toContainText(/Made Up|1204|1188|With /);
      for (const name of [copy.likes.like, copy.share.open, copy.report.open, copy.post.remove]) await expect(page.getByRole("button", { name })).toHaveCount(0);
      await expect(page.getByRole("group", { name: copy.likes.actions })).toHaveCount(0);
    };
    await nothingSaid();
    if (layout === "grid") {
      await expect(page.locator("[data-stack-badge]")).toHaveText([String(TOGETHER_COUNT)]);
      return;
    }
    await expect(page.getByText(TOGETHER_CAPTION, { exact: true })).toHaveCount(1);
    for (const at of [2, 3]) {
      await swipe(page, 1);
      await expect(place(page, at)).toBeVisible();
    }
    await expect(photograph(page, TOGETHER_IDS[2]!)).toBeVisible();
    await nothingSaid();
  });
}
