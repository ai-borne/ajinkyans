import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { FULL_SIZE_PAST } from "../lib/viewer-gestures.ts";
import { FEED_PHOTOS } from "./fake-data.ts";
import { TOGETHER_CAPTION, TOGETHER_COUNT, TOGETHER_COVER, TOGETHER_IDS } from "./fake-posts.ts";
import { settled } from "./look.ts";
import { expect, tab, test } from "./member.ts";
import { besideReady, onPhoto, openDetails, openInViewer, photoRoom, touch, viewerOf } from "./viewer.ts";

// The photo viewer in the real build: the photograph goes with the finger, zooms towards it and sharpens, and the controls keep out of
// its way. Widths and what a browser does with a pointer cannot be seen anywhere else.

const FEED = MEMBER_PATHS.feed;
const SECOND = FEED_PHOTOS[1]!.id;
/** Longer than a tap waits to see whether it is the first of two. */
const A_TAP_APART = 400;

test("the photograph goes with the pointer, the next one beside it, and a long pull moves on to it", async ({ memberPage: page }) => {
  await openInViewer(page, FEED, SECOND);
  const { width, height } = page.viewportSize()!;
  const middle = height / 2;
  await page.mouse.move(width * 0.8, middle);
  await page.mouse.down();
  await page.mouse.move(width * 0.5, middle, { steps: 6 });
  const carried = await photoRoom(page);
  expect(carried.x).toBeLessThan(-width * 0.2);
  expect(carried.x).toBeGreaterThan(-width * 0.31);
  const next = (await viewerOf(page).locator("[data-viewer-photo]").last().boundingBox())!;
  expect(next.x, "the next photograph has come into sight").toBeLessThan(width);
  await page.mouse.up();
  await onPhoto(page, FEED_PHOTOS[2]!.id);
  await settled(page);
  expect((await photoRoom(page)).x).toBeCloseTo(0, 0);
});

test("a pull let go too soon springs back, and the first photograph stays", async ({ memberPage: page }) => {
  await openInViewer(page, FEED, SECOND);
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  await page.mouse.move(width / 2 - 45, height / 2, { steps: 4 });
  // Held a while: it was not a flick.
  await page.waitForTimeout(A_TAP_APART);
  await page.mouse.up();
  await settled(page);
  expect((await photoRoom(page)).x).toBeCloseTo(0, 0);
  await onPhoto(page, SECOND);
});

test("there is more room between two posts than between two photographs of one, and a swipe goes on across it", async ({ memberPage: page }) => {
  await openInViewer(page, FEED, TOGETHER_COVER.id);
  const { width } = page.viewportSize()!;
  const room = async () => {
    await settled(page);
    const [before, open, after] = await Promise.all([0, 1, 2].map(async (n) => (await viewerOf(page).locator("[data-viewer-photo]").nth(n).boundingBox())!));
    return { before: open!.x - before!.x - width, after: after!.x - open!.x - width };
  };
  const first = await room();
  expect(first.before).toBeGreaterThan(first.after * 3);
  for (const id of TOGETHER_IDS.slice(1)) {
    await besideReady(page);
    await page.keyboard.press("ArrowRight");
    await onPhoto(page, id);
  }
  const end = await room();
  expect(end.before).toBeCloseTo(first.after, 0);
  expect(end.after).toBeCloseTo(first.before, 0);
  await touch(page, [[{ x: width * 0.8, y: 300 }], [{ x: width * 0.5, y: 300 }], [{ x: width * 0.2, y: 300 }]]);
  await expect(viewerOf(page).getByRole("status")).toBeEmpty();
});

test("two fingers zoom towards the spot between them", async ({ memberPage: page }) => {
  await openInViewer(page, FEED, SECOND);
  const before = await photoRoom(page);
  const spot = { x: before.width * 0.4, y: before.height * 0.5 };
  const apart = (by: number) => [{ x: spot.x - by, y: spot.y }, { x: spot.x + by, y: spot.y }];
  // All the way in, so that the photograph is wider than any screen here. A narrower one stays in the middle.
  await touch(page, [20, 30, 40, 50, 60, 70, 80].map(apart));
  await settled(page);
  const after = await photoRoom(page);
  expect(after.width / before.width).toBeCloseTo(4, 1);
  // Where the spot was across the photograph, before and after.
  expect((spot.x - after.x) / after.width).toBeCloseTo((spot.x - before.x) / before.width, 2);
});

test("the full-size copy is asked for once, only past 2x, and the photograph's size is right at every step", async ({ memberPage: page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.includes("/image/master")) asked.push(pathname);
  });
  const viewer = await openInViewer(page, FEED, SECOND);
  const { width } = await photoRoom(page);
  const [closer, further] = [copy.archive.zoomIn, copy.archive.zoomOut].map((name) => viewer.getByRole("button", { name, exact: true }));
  const at = async (scale: number) => {
    await expect.poll(async () => (await photoRoom(page)).width / width).toBeCloseTo(scale, 1);
  };
  for (let scale = 2; scale <= FULL_SIZE_PAST; scale += 1) {
    await closer!.click();
    await at(scale);
  }
  expect(asked).toEqual([]);
  await closer!.click();
  await at(FULL_SIZE_PAST + 1);
  await expect.poll(() => asked).toEqual([`/api/v1/photos/${SECOND}/image/master`]);
  await further!.click();
  await closer!.click();
  await at(FULL_SIZE_PAST + 1);
  expect(asked).toHaveLength(1);
});

test("a mouse wheel zooms the photograph and not the page", async ({ memberPage: page }) => {
  await openInViewer(page, FEED, SECOND);
  const { width, height } = page.viewportSize()!;
  const before = await photoRoom(page);
  // Sent to the page itself, since a phone's browser has no wheel to turn.
  const stopped = await page.evaluate(
    ([x, y]) => !document.querySelector("[data-viewer-stage]")!.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, clientX: x, clientY: y, bubbles: true, cancelable: true })),
    [width / 2, height / 2] as const,
  );
  expect(stopped).toBe(true);
  await expect.poll(async () => (await photoRoom(page)).width).toBeGreaterThan(before.width * 1.8);
});

test("one tap sends every control away and the next brings them back; a hidden one takes no press", async ({ memberPage: page }) => {
  const viewer = await openInViewer(page, FEED, SECOND);
  const controls = viewer.locator("[data-viewer-controls]");
  const { width, height } = page.viewportSize()!;
  const tap = () => page.mouse.click(width / 2, height / 2);
  const close = (await viewer.getByRole("button", { name: copy.archive.close }).boundingBox())!;
  await tap();
  await expect(controls).toHaveCSS("opacity", "0");
  await page.waitForTimeout(A_TAP_APART);
  // Where the close button was is now the photograph, so a press there brings the controls back and closes nothing.
  await page.mouse.click(close.x + close.width / 2, close.y + close.height / 2);
  await expect(controls).toHaveCSS("opacity", "1");
  await expect(viewer).toBeVisible();
  await page.waitForTimeout(A_TAP_APART);
  await tap();
  await expect(controls).toHaveCSS("opacity", "0");
  // As the keyboard or a screen reader reaches one. Safari's Tab passes buttons by unless the member has set it not to.
  await viewer.getByRole("button", { name: copy.photo.more }).focus();
  await expect(controls).toHaveCSS("opacity", "1");
});

test("a phone has no arrows; a wider screen has them at the photograph's sides, half-way down, and the arrow keys work on both", async ({ memberPage: page }) => {
  const viewer = await openInViewer(page, FEED, SECOND);
  const { width, height } = page.viewportSize()!;
  const [previous, next] = [copy.archive.previous, copy.archive.next].map((name) => viewer.getByRole("button", { name, exact: true }));
  if (width < 768) {
    await expect(previous!).toHaveCount(0);
    await expect(next!).toHaveCount(0);
  } else {
    await page.mouse.move(width / 2, height / 2);
    await expect(viewer.locator(".viewer-arrow").first()).toHaveCSS("opacity", "1");
    const [left, right] = [(await previous!.boundingBox())!, (await next!.boundingBox())!];
    expect(left.x).toBeLessThan(40);
    expect(right.x + right.width).toBeGreaterThan(width - 40);
    for (const arrow of [left, right]) expect(Math.abs(arrow.y + arrow.height / 2 - height / 2)).toBeLessThan(2);
    await next!.click();
    await onPhoto(page, FEED_PHOTOS[2]!.id);
    await previous!.click();
    await onPhoto(page, SECOND);
  }
  await page.keyboard.press("ArrowRight");
  await onPhoto(page, FEED_PHOTOS[2]!.id);
  await page.keyboard.press("ArrowLeft");
  await onPhoto(page, SECOND);
});

test("a phone held sideways has no arrows either, and nothing lies over anything else", async ({ memberPage: page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const viewer = await openInViewer(page, FEED, TOGETHER_COVER.id);
  await expect(viewer.getByRole("button", { name: copy.archive.next, exact: true })).toHaveCount(0);
  const zoom = (await viewer.getByRole("button", { name: copy.archive.zoomIn }).boundingBox())!;
  const menu = (await viewer.getByRole("button", { name: copy.photo.more }).boundingBox())!;
  const words = (await viewer.getByText(TOGETHER_CAPTION).boundingBox())!;
  expect(zoom.y).toBeGreaterThanOrEqual(menu.y + menu.height);
  expect(words.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
});

test("the post's words are under its photograph, and which one it is over it", async ({ memberPage: page }) => {
  const viewer = await openInViewer(page, FEED, TOGETHER_COVER.id);
  await expect(viewer.getByRole("status")).toHaveText(copy.post.place(1, TOGETHER_COUNT));
  await expect(viewer.getByText(`${TOGETHER_COVER.uploader_username} · ${TOGETHER_COVER.batch_year}`, { exact: true })).toBeVisible();
  await expect(viewer.getByText(TOGETHER_CAPTION, { exact: true })).toBeVisible();
  await expect(viewer.getByRole("button", { name: copy.likes.likeWithCount(TOGETHER_COVER.like_count), exact: true })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await onPhoto(page, TOGETHER_IDS[1]!);
  await expect(viewer.getByRole("status")).toHaveText(copy.post.place(2, TOGETHER_COUNT));
});

test("the photograph's own page, opened from its details, scrolls, and so does the Feed after it", async ({ memberPage: page }) => {
  await openInViewer(page, FEED, SECOND);
  // The details sheet and the viewer under it both hold the page still, and the link takes the two away at once.
  await (await openDetails(page)).getByRole("link", { name: copy.archive.open }).click();
  await expect(page).toHaveURL(new RegExp(`/photo/${SECOND}$`));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("body")).toHaveCSS("overflow-y", "visible");
  await tab(page, copy.nav.feed).click();
  await expect(page).toHaveURL(new RegExp(`${FEED}$`));
  await expect(page.locator(`button[data-photo-id="${SECOND}"]`)).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow-y", "visible");
});

test.describe("for someone who has asked for less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("the next photograph is there at once, with nothing sliding or fading", async ({ memberPage: page }) => {
    const viewer = await openInViewer(page, FEED, SECOND);
    await page.keyboard.press("ArrowRight");
    const running = await viewer.evaluate((element) => element.getAnimations({ subtree: true }).length);
    expect(running).toBe(0);
    await onPhoto(page, FEED_PHOTOS[2]!.id);
  });
});
