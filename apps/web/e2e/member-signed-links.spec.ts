import type { Page } from "@playwright/test";
import { PHOTO_PAGE_SIZE, photoImagePath, photoVersion } from "@ajinkyans/core";
import { FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { E2E_ADDRESSES } from "../lib/e2e-env.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { ADMIN_EMAIL } from "./fake-accounts.ts";
import { FEED_PHOTOS } from "./fake-data.ts";
import { photoLookups } from "./fake-lookups.ts";
import { emptyStorage, fillStorage } from "./device-photos.ts";
import { expect, live, signIn, test, tiles } from "./member.ts";
import { picturesAsked } from "./picture-counter.ts";

// Signed links, the copies shared at the edge and the next page fetched ahead, in the real build with its real server, local
// storage and local edge cache.

const lookedUp = () => photoLookups(E2E_ADDRESSES.backend);
const firstPicture = async (page: Page) => (await tiles(page).first().locator("img").getAttribute("src"))!;

async function openFeed(page: Page): Promise<void> {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await expect(tiles(page)).toHaveCount(PHOTO_PAGE_SIZE);
}

test.describe("pictures by signed link", () => {
  test.use({ pictures: "real" });
  test.beforeEach(({ picture }) => fillStorage(picture));
  test.afterAll(() => emptyStorage());

  test("cost the database nothing, on the first page and on the next", async ({ memberPage: page }) => {
    const [looks, pictures] = [(await lookedUp()).length, (await picturesAsked(E2E_ADDRESSES.member)).length];
    await openFeed(page);
    await page.getByRole("button", { name: copy.archive.loadMore }).click();
    await expect(tiles(page)).toHaveCount(FEED_PHOTOS.length);
    for (const tile of await tiles(page).all()) {
      await tile.scrollIntoViewIfNeeded();
      await expect.poll(() => tile.locator("img").evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    expect(new Set((await picturesAsked(E2E_ADDRESSES.member)).slice(pictures)).size).toBe(FEED_PHOTOS.length);
    expect((await lookedUp()).slice(looks)).toEqual([]);
  });

  test("are looked up as before when the link is spoiled, and never sent to someone signed out", async ({ memberPage: page, request }) => {
    await openFeed(page);
    const address = await firstPicture(page);
    expect(address).toMatch(/[?&]sig=[0-9a-f]{64}$/);
    const spoiled = address.replace(/.$/, (last) => (last === "0" ? "1" : "0"));
    const before = (await lookedUp()).length;
    expect((await page.request.get(address)).status()).toBe(200);
    expect((await lookedUp()).slice(before)).toEqual([]);
    expect((await page.request.get(spoiled)).status()).toBe(200);
    expect((await lookedUp()).slice(before)).toEqual([FEED_PHOTOS[0]!.id]);
    expect((await request.get(`${E2E_ADDRESSES.member}${address}`)).status()).toBe(401);
  });

  test("come from the edge for the next member, with storage not even asked, and not for a stranger to the link", async ({ memberPage: page, context }) => {
    await openFeed(page);
    const address = await firstPicture(page);
    await page.request.get(address);
    await emptyStorage();
    const timing = async (path: string) => {
      const response = await page.request.get(path);
      return { status: response.status(), steps: response.headers()["server-timing"] ?? "" };
    };
    await expect.poll(async () => (await timing(address)).steps).toContain("edge-read");

    await signIn(context, ADMIN_EMAIL);
    await openFeed(page);
    const theirs = await firstPicture(page);
    expect(theirs).not.toBe(address);
    const linked = await timing(theirs);
    expect(linked.status).toBe(200);
    expect(linked.steps).toContain("edge-read");
    expect(linked.steps).not.toMatch(/r2-read|db-photos/);
    // The first member's link is nothing to the second: the database decides again.
    expect((await timing(address)).steps).toContain("db-photos");
    // The original is never at the edge, so with storage empty there is none.
    const original = await timing(photoImagePath(FEED_PHOTOS[0]!.id, "master", photoVersion(FEED_PHOTOS[0]!.updated_at)));
    expect(original.status).toBe(404);
    expect(original.steps).not.toContain("edge-read");
  });
});

test.describe("the next page", () => {
  const nextPages = (page: Page): string[] => {
    const reads: string[] = [];
    page.on("request", (request) => {
      const { pathname, search } = new URL(request.url());
      if (pathname === FEED_PATH) reads.push(search);
    });
    return reads;
  };

  test("is read ahead once, and is on the screen as soon as it is asked for, with the server held", async ({ memberPage: page }) => {
    const reads = nextPages(page);
    await openFeed(page);
    await expect.poll(() => reads.length).toBe(1);
    await page.waitForLoadState("networkidle");
    expect(new URLSearchParams(reads[0]).get("id")).toBe(FEED_PHOTOS[PHOTO_PAGE_SIZE - 1]!.id);
    await page.route(`**${FEED_PATH}**`, () => new Promise(() => undefined));
    await page.getByRole("button", { name: copy.archive.loadMore }).click();
    await expect(tiles(page)).toHaveCount(FEED_PHOTOS.length);
    expect(reads).toHaveLength(1);
  });

  test("waits to be asked for on a phone that is saving data", async ({ memberPage: page }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "connection", { configurable: true, get: () => ({ saveData: true, effectiveType: "4g" }) }));
    const reads = nextPages(page);
    await openFeed(page);
    await page.waitForLoadState("networkidle");
    expect(reads).toEqual([]);
    await page.getByRole("button", { name: copy.archive.loadMore }).click();
    await expect(tiles(page)).toHaveCount(FEED_PHOTOS.length);
    expect(reads).toHaveLength(1);
  });
});
