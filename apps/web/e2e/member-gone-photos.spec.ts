import type { Page } from "@playwright/test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_LIMITS, KEPT_PHOTOS_QUESTION, LISTS_FRESH_MS, LIST_QUESTIONS, PHOTO_PAGE_SIZE, devicePhotoName, photoVersion } from "@ajinkyans/core";
import { FEED_PARAMS, FEED_PATH, GONE_PHOTOS_PATH, feedCursorFrom, feedPagePath, type FeedPost } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { DEVICE_PHOTO_CACHES } from "../lib/device-photo-stores.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { add } from "./adding.ts";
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
  let holder: Page | null = null;
  test.afterEach(async () => void (await holder?.close()));
  /** The app is open once, so that the store is this member's, and is then closed with these photographs in it. */
  async function closedWith(page: Page, names: string[]): Promise<Page> {
    await page.goto(MEMBER_PATHS.settings);
    await live(page);
    await workerReady(page);
    await expect.poll(async () => Object.keys(await photosKept(page))).toEqual([MEMBER.id]);
    await keep(page, names);
    // A phone keeps its stores on the disk. This browser has them in memory, and may drop them once no page and no service worker has them
    // open. So another page, at a picture that starts nothing of the app, holds them open from here to the end of the test.
    holder = await page.context().newPage();
    await holder.goto("/icon.svg");
    await holder.evaluate(async () => void Object.assign(window, { held: await Promise.all((await caches.keys()).map((name) => caches.open(name))) }));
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
  const MORE = PHOTO_PAGE_SIZE * 5 - 3 - FEED_PHOTOS.length;
  const TOTAL = FEED_PHOTOS.length + MORE;
  const COVERS = [...FEED_PHOTOS.map(({ id }) => id), ...Array.from({ length: MORE }, (_, n) => stillThere(1000 + n))];
  type Server = { gone: Set<string>; questions: string[][]; until: Promise<void>; refuses: boolean };

  /** The server's Feed made five pages long. What is in `gone` is on none of its lists, and is named to whoever asks. */
  async function longFeed(page: Page): Promise<Server> {
    const server: Server = { gone: new Set(), questions: [], until: Promise.resolve(), refuses: false };
    let all: FeedPost[] | null = null;
    await page.route(`**${FEED_PATH}*`, async (route) => {
      const { searchParams } = new URL(route.request().url());
      if (searchParams.has(FEED_PARAMS.postId)) return route.continue();
      await server.until;
      const read = async (path: string) => ((await (await route.fetch({ url: new URL(path, route.request().url()).href })).json()) as { posts: FeedPost[] }).posts;
      if (!all) {
        const first = await read(FEED_PATH);
        const real = [...first, ...(await read(feedPagePath({ cursor: feedCursorFrom(first.at(-1)!) })))];
        const last = real.at(-1)!;
        const more = Array.from({ length: MORE }, (_, n) => ({
          ...last, id: uuid(4, 1000 + n), created_at: new Date(Date.parse(last.created_at) - (n + 1) * 60_000).toISOString(), photo_count: 1, photos: [{ ...last.photos[0]!, id: COVERS[FEED_PHOTOS.length + n]! }],
        }));
        all = [...real, ...more];
      }
      const after = all.findIndex(({ id }) => id === searchParams.get(FEED_PARAMS.id)) + 1;
      await route.fulfill({ json: { posts: all.slice(after).filter(({ photos }) => photos.every(({ id }) => !server.gone.has(id))).slice(0, PHOTO_PAGE_SIZE) } });
    });
    await page.route(`**${GONE_PHOTOS_PATH}`, async (route) => {
      const { photoIds } = route.request().postDataJSON() as { photoIds: string[] };
      await server.until;
      await route.fulfill(server.refuses ? { status: 429, json: { error: "made up" } } : { json: { gone: photoIds.filter((id) => server.gone.has(id)) } });
      server.questions.push(photoIds);
    });
    return server;
  }
  const tile = (page: Page, id: string) => page.locator(`button[data-photo-id="${id}"]`);
  const aWhileLater = (page: Page, ms = LISTS_FRESH_MS * 2) => page.clock.fastForward(ms);
  const comesBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
  const place = (page: Page) => page.evaluate(() => window.scrollY);
  const drawn = (page: Page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const inSight = (page: Page) =>
    tiles(page).evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().bottom > 0 && one.getBoundingClientRect().top < window.innerHeight).map((one) => (one as HTMLElement).dataset.photoId!));

  let server: Server;
  test.beforeEach(async ({ memberPage: page }) => {
    await page.clock.install();
    server = await longFeed(page);
    await page.goto(MEMBER_PATHS.feed);
    await live(page);
    await firstPageShown(page);
    await readOn(page, TOTAL);
  });

  test("does not show one that is gone when the member comes back from another tab", async ({ memberPage: page }) => {
    const id = COVERS[1]!;
    await tab(page, copy.nav.me).click();
    await expect(page).toHaveURL(MEMBER_PATHS.me);
    let answer: () => void = () => undefined;
    server.until = new Promise((resolve) => (answer = resolve));
    server.gone.add(id);
    await aWhileLater(page);
    await tab(page, copy.nav.feed).click();
    // The member is quicker than the server, and has gone on past the first page with what the app still had.
    await expect(async () => {
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      expect(await tiles(page).count()).toBeGreaterThan(PHOTO_PAGE_SIZE);
    }).toPass();
    await expect(tile(page, id)).toHaveCount(1);
    answer();
    await expect(tile(page, id)).toHaveCount(0);
    await readOn(page, TOTAL - 1);
    await expect(tile(page, id)).toHaveCount(0);
  });

  test("does not show one that is gone from the first, a middle or the last page at the first return, four pages down", async ({ memberPage: page }) => {
    let left = TOTAL;
    for (const at of [1, PHOTO_PAGE_SIZE * 2 + 5, TOTAL - 2]) {
      const id = COVERS[at]!;
      await expect(tile(page, id)).toHaveCount(1);
      server.gone.add(id);
      await comesBack(page);
      await expect(tile(page, id)).toHaveCount(0);
      left -= 1;
      await readOn(page, left);
      await expect(tile(page, id)).toHaveCount(0);
      await aWhileLater(page);
    }
  });

  test("keeps the member's place to the pixel when nothing is gone, or nobody can say", async ({ memberPage: page }) => {
    await page.evaluate(() => window.scrollBy({ top: -window.innerHeight * 3, behavior: "instant" }));
    await drawn(page);
    const before = [await place(page), await inSight(page)];
    expect(before[0]).toBeGreaterThan(0);
    await comesBack(page);
    await expect.poll(() => new Set(server.questions.flat()).size).toBeGreaterThanOrEqual(TOTAL);
    // Those the member is looking at come first.
    expect(server.questions[0]).toEqual(expect.arrayContaining(before[1] as string[]));
    // The pages of the hour are used up. The member goes in and out all the same.
    server.refuses = true;
    server.gone.add((before[1] as string[])[0]!);
    for (let time = 0; time < 5; time += 1) {
      await aWhileLater(page);
      const asked = server.questions.length;
      await comesBack(page);
      await expect.poll(() => server.questions.length).toBe(asked + 1);
    }
    await drawn(page);
    expect([await place(page), await inSight(page)]).toEqual(before);
    await expect(tiles(page)).toHaveCount(TOTAL);
    await expect(page.getByRole("alert").filter({ hasText: /./ })).toHaveCount(0);
  });

  test("asks within the first minute only about what is on the screen, once in twenty seconds, and that goes too", async ({ memberPage: page }) => {
    await comesBack(page);
    await expect.poll(() => new Set(server.questions.flat()).size).toBeGreaterThanOrEqual(TOTAL);
    const asked = server.questions.length;
    const [id] = await inSight(page);
    server.gone.add(id!);
    await comesBack(page);
    await aWhileLater(page, LIST_QUESTIONS.screenAgainMs);
    expect(server.questions).toHaveLength(asked);
    await comesBack(page);
    await expect(tile(page, id!)).toHaveCount(0);
    expect(server.questions).toHaveLength(asked + 1);
    expect(server.questions.at(-1)!.length).toBeLessThan(TOTAL);
  });

  test("does not disturb somebody who chooses photographs and writes about them until they are done", async ({ memberPage: page, picture }) => {
    const id = COVERS[1]!;
    const sheet = await add(page, ["made-up-well.jpg"], picture);
    await sheet.getByRole("textbox", { name: copy.upload.note }).fill("Made up, by the well");
    server.gone.add(id);
    await aWhileLater(page);
    await comesBack(page);
    await expect.poll(() => new Set(server.questions.flat()).size).toBeGreaterThanOrEqual(TOTAL);
    await drawn(page);
    await expect(tile(page, id)).toHaveCount(1);
    await expect(sheet.getByRole("textbox", { name: copy.upload.note })).toHaveValue("Made up, by the well");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(tile(page, id)).toHaveCount(0);
  });
});
