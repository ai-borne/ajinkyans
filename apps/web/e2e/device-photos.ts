import type { Page } from "@playwright/test";
import { photoObjectKeys } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { DEVICE_PHOTO_CACHES, DEVICE_PHOTO_LOCK } from "../lib/device-photo-stores.ts";
import { E2E_ADDRESSES } from "../lib/e2e-env.ts";
import { FEED_PHOTOS } from "./fake-data.ts";
import { expect, live, tiles } from "./member.ts";
import { picturesAsked } from "./picture-counter.ts";

// For the tests of the photographs kept on the device: pictures in the preview server's own local storage, which is a folder on
// this computer and never the real one, and a look at everything the browser keeps.

const BUCKET = `${E2E_ADDRESSES.member}/cdn-cgi/local/explorer/api/r2/buckets/ajinkyans-photos/objects`;
const FILES = FEED_PHOTOS.flatMap(({ id }) => Object.values(photoObjectKeys(id)));

async function onEachFile(init: RequestInit): Promise<void> {
  for (const key of FILES) {
    const { ok, status } = await fetch(`${BUCKET}/${encodeURIComponent(key)}`, init);
    if (!ok) throw new Error(`The local storage answered ${status} for ${key}`);
  }
}
export const fillStorage = (picture: Buffer) => onEachFile({ method: "PUT", headers: { "content-type": "image/jpeg" }, body: new Uint8Array(picture) });
export const emptyStorage = () => onEachFile({ method: "DELETE" });

/** Every address this browser keeps an answer for, by the name of the cache it is in. Looking takes its turn, as the app does. */
export const everythingKept = (page: Page): Promise<Record<string, string[]>> =>
  page.evaluate(
    async (lock) =>
      await navigator.locks.request(lock, async () => {
        const names = await caches.keys();
        const kept = await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname)));
        return Object.fromEntries(names.map((name, index) => [name, kept[index]!]));
      }),
    DEVICE_PHOTO_LOCK,
  );

/** The photographs kept, by the member they are kept for. A member with an open store and nothing in it yet is there too. */
export async function photosKept(page: Page): Promise<Record<string, string[]>> {
  const all = Object.entries(await everythingKept(page)).filter(([name]) => name.startsWith(DEVICE_PHOTO_CACHES));
  return Object.fromEntries(all.map(([name, kept]) => [name.slice(DEVICE_PHOTO_CACHES.length), kept]));
}

/** The photographs whose pictures the app's server was asked for while something was done. */
export async function askedFor(work: () => Promise<void>): Promise<string[]> {
  const before = (await picturesAsked(E2E_ADDRESSES.member)).length;
  await work();
  return (await picturesAsked(E2E_ADDRESSES.member)).slice(before);
}

/** Waits until the service worker answers for this page. On a browser's very first visit it takes over part-way through. */
export const workerReady = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null);

/** Opens a screen of photographs and goes down it until every one of them has been drawn. */
export async function seeAll(page: Page, path: string, count = FEED_PHOTOS.length): Promise<void> {
  await page.goto(path);
  await live(page);
  await workerReady(page);
  await page.getByRole("button", { name: copy.archive.loadMore }).click();
  await expect(tiles(page)).toHaveCount(count);
  for (const tile of await tiles(page).all()) {
    await tile.scrollIntoViewIfNeeded();
    await expect.poll(() => tile.locator("img").evaluate((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
}

/** Whether the browser's own cache, which no page can look into, would answer for an address without asking anyone. */
export const inBrowserCache = (page: Page, address: string): Promise<boolean> =>
  page.evaluate(async (path) => {
    try {
      return (await fetch(path, { cache: "only-if-cached", mode: "same-origin" })).ok;
    } catch {
      return false;
    }
  }, address);

/** Milliseconds from the tap on a tile to its larger photograph being ready to draw, timed inside the page. */
export async function timeToPhoto(page: Page, id: string): Promise<number> {
  await page.evaluate(() => {
    const store = window as unknown as { shown: Promise<number> };
    store.shown = new Promise((resolve) => {
      document.addEventListener(
        "click",
        (event) => {
          const look = () => {
            const picture = document.querySelector<HTMLImageElement>('[role="dialog"] img[src*="/image/display"]');
            if (picture?.complete && picture.naturalWidth > 0) resolve(performance.now() - event.timeStamp);
            else requestAnimationFrame(look);
          };
          look();
        },
        { once: true, capture: true },
      );
    });
  });
  await page.locator(`button[data-photo-id="${id}"]`).click();
  return page.evaluate(() => (window as unknown as { shown: Promise<number> }).shown);
}
