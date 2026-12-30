import type { Page } from "@playwright/test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_LIMITS, KEPT_PHOTOS_QUESTION, LISTS_FRESH_MS, PHOTO_PAGE_SIZE, devicePhotoName, photoVersion } from "@ajinkyans/core";
import { FEED_PARAMS, FEED_PATH, GONE_PHOTOS_PATH, feedCursorFrom, feedPagePath, type FeedPost } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { DEVICE_PHOTO_CACHES } from "../lib/device-photo-stores.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { emptyStorage, fillStorage, photosKept, workerReady } from "./device-photos.ts";
import { FEED_PHOTOS, MEMBER, uuid } from "./fake-data.ts";
import { stillThere } from "./fake-posts.ts";
import { expect, firstPageShown, live, readOn, tab, test, tiles } from "./member.ts";

// A photograph that was removed, held or is not for this member any more: it leaves the phone when the app is next opened, and an open
// Feed when the member comes back to it.

const GONE = uuid(8, 1);

test.describe("the copies on the phone", () => {
  test.use({ serviceWorkers: "allow", pictures: "real" });
  test.beforeAll(({ picture }) => fillStorage(picture));
  test.afterAll(() => emptyStorage());

  const kept = async (page: Page) => (await photosKept(page))[MEMBER.id] ?? [];
  // With the marks the service worker gives a copy: without them it would be taken for one whose days are over, and go for that.
  const keep = (page: Page, names: string[]) =>
    page.evaluate(
      async ({ store, names, by }) => {
        const cache = await caches.open(store);
        for (const name of names) await cache.put(name, new Response("x", { headers: { "content-length": "1", "x-kept-at": String(Date.now()), [by]: "someone" } }));
      },
      { store: DEVICE_PHOTO_CACHES + MEMBER.id, names, by: DEVICE_PHOTO_BY },
    );
  /** The app is open once, so that the store is this member's, and is then closed with these photographs in it. */
  async function closedWith(page: Page, names: string[]): Promise<Page> {
    await page.goto(MEMBER_PATHS.settings);
    await live(page);
    await workerReady(page);
    await expect.poll(async () => Object.keys(await photosKept(page))).toEqual([MEMBER.id]);
    await keep(page, names);
    const next = await page.context().newPage();
    await page.close();
    return next;
  }

  test("of one that is gone are wiped when the app opens at the Feed, in every size and version, and the others stay", async ({ memberPage }) => {
    const [seen] = FEED_PHOTOS;
    const others = [devicePhotoName({ variant: "display", id: seen!.id, version: photoVersion(seen!.updated_at)! }), devicePhotoName({ variant: "thumb", id: stillThere(1), version: "1" })];
    const copies = (["thumb", "display"] as const).flatMap((variant) => ["1", "2"].map((version) => devicePhotoName({ variant, id: GONE, version })));
    const page = await closedWith(memberPage, [...others, ...copies]);
    await page.goto(MEMBER_PATHS.feed);
    await expect.poll(async () => (await kept(page)).filter((name) => name.includes(GONE))).toEqual([]);
    expect(await kept(page)).toEqual(expect.arrayContaining(others));
  });

  test("are asked about in several questions when the phone is full, and only after a photograph is on the screen", async ({ memberPage }) => {
    // The one that is gone was kept last: the oldest make way for what the Feed itself shows.
    const ids = [...Array.from({ length: DEVICE_PHOTO_LIMITS.thumb - 1 }, (_, index) => stillThere(index)), GONE];
    const full = ids.map((id) => devicePhotoName({ variant: "thumb", id, version: "1" }));
    const page = await closedWith(memberPage, full);
    const questions: { ids: string[]; pictures: number }[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname !== GONE_PHOTOS_PATH) return;
      questions.push({ ids: (request.postDataJSON() as { photoIds: string[] }).photoIds, pictures: shown.size });
    });
    const shown = new Set<string>();
    page.on("requestfinished", (request) => void (request.resourceType() === "image" && request.url().includes("/image/thumb") && shown.add(request.url())));
    await page.goto(MEMBER_PATHS.feed);
    await expect.poll(async () => (await kept(page)).filter((name) => name.includes(GONE))).toEqual([]);
    await expect.poll(() => questions.some(({ ids }) => ids.includes(stillThere(PHOTO_PAGE_SIZE * 2)))).toBe(true);
    expect(questions.length).toBeGreaterThan(1);
    for (const { ids } of questions) expect(ids.length).toBeLessThanOrEqual(KEPT_PHOTOS_QUESTION.ids);
    const asked = questions.flatMap(({ ids }) => ids);
    expect(new Set(asked).size).toBe(asked.length);
    expect(questions[0]!.pictures).toBeGreaterThan(0);
  });
});

test.describe("the open Feed", () => {
  /** From now on the server's lists are without this photograph. A page that had it is filled up from the next one, as the database does. */
  const remove = (page: Page, id: string, until: Promise<void> = Promise.resolve()) =>
    page.route(`**${FEED_PATH}*`, async (route) => {
      await until;
      const response = await route.fetch();
      const { posts } = (await response.json()) as { posts: FeedPost[] };
      const left = posts.filter(({ photos }) => photos.every((photo) => photo.id !== id));
      if (left.length < posts.length && posts.length === PHOTO_PAGE_SIZE) {
        const next = await route.fetch({ url: new URL(feedPagePath({ cursor: feedCursorFrom(posts.at(-1)!) }), route.request().url()).href });
        left.push(...((await next.json()) as { posts: FeedPost[] }).posts.slice(0, 1));
      }
      await route.fulfill({ response, json: { posts: left } });
    });
  const tile = (page: Page, id: string) => page.locator(`button[data-photo-id="${id}"]`);
  const aWhileLater = (page: Page) => page.clock.fastForward(LISTS_FRESH_MS * 2);
  const comesBack = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event("visibilitychange")));
  const firstPageRead = (page: Page) =>
    page.waitForResponse((response) => {
      const { pathname, searchParams } = new URL(response.url());
      return pathname === FEED_PATH && !searchParams.has(FEED_PARAMS.id);
    });

  test.beforeEach(async ({ memberPage: page }) => {
    await page.clock.install();
    await page.goto(MEMBER_PATHS.feed);
    await live(page);
    await firstPageShown(page);
    await readOn(page, FEED_PHOTOS.length);
  });

  test("does not show one that is gone when the member comes back from another tab", async ({ memberPage: page }) => {
    const { id } = FEED_PHOTOS[1]!;
    await tab(page, copy.nav.me).click();
    await expect(page).toHaveURL(MEMBER_PATHS.me);
    let answer: () => void = () => undefined;
    await remove(page, id, new Promise((resolve) => (answer = resolve)));
    await aWhileLater(page);
    await tab(page, copy.nav.feed).click();
    // The member is quicker than the server, and has gone on past the first page with what the app still had.
    await readOn(page, FEED_PHOTOS.length);
    await expect(tile(page, id)).toHaveCount(1);
    answer();
    await expect(tile(page, id)).toHaveCount(0);
    await readOn(page, FEED_PHOTOS.length - 1);
    await expect(tile(page, id)).toHaveCount(0);
  });

  test("does not show one that is gone when the app was only put away", async ({ memberPage: page }) => {
    const { id } = FEED_PHOTOS[1]!;
    await remove(page, id);
    await aWhileLater(page);
    await comesBack(page);
    await expect(tile(page, id)).toHaveCount(0);
    await readOn(page, FEED_PHOTOS.length - 1);
  });

  test("keeps the member's place when nothing on it is gone", async ({ memberPage: page }) => {
    const place = () => page.evaluate(() => Math.round(window.scrollY));
    const before = await place();
    expect(before).toBeGreaterThan(0);
    await aWhileLater(page);
    const read = firstPageRead(page);
    await comesBack(page);
    await read;
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await place()).toBe(before);
    await expect(tiles(page)).toHaveCount(FEED_PHOTOS.length);
  });
});
