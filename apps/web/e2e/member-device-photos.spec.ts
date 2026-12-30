import type { Page } from "@playwright/test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_LIMITS, devicePhotoName, photoImagePath, photoVersion, sharedImagePath, type DevicePhotoVariant } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { BOT_CHECK } from "../lib/bot-check.ts";
import { DEVICE_PHOTO_CACHES } from "../lib/device-photo-stores.ts";
import { SHARE_COOKIE } from "../lib/family-cookie.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { OLD_COPIES_CLEARED } from "../lib/old-copies.ts";
import { FULL_SIZE_PAST } from "../lib/viewer-gestures.ts";
import { ACCOUNTS, ADMIN_EMAIL } from "./fake-accounts.ts";
import { FEED_PHOTOS, MEMBER, MEMBER_EMAIL } from "./fake-data.ts";
import { FAMILY_PHOTO_IDS } from "./fake-posts.ts";
import { FAMILY_HASH } from "./fake-screens.ts";
import { askedFor, emptyStorage, everythingKept, fillStorage, inBrowserCache, photosKept, seeAll, timeToPhoto, workerReady } from "./device-photos.ts";
import { expect, live, signIn, test } from "./member.ts";
import { heading, RESPONDS_WITHIN_MS } from "./taps.ts";
import { openInViewer, openPhoto } from "./viewer.ts";
import { settingsAddress } from "./settings.ts";

// The photographs kept on the device, in the real build with the real service worker, server and local storage. What matters most:
// nothing of one member's is ever there for the next person on the same phone.

test.use({ serviceWorkers: "allow", pictures: "real" });
test.beforeAll(({ picture }) => fillStorage(picture));
test.afterAll(() => emptyStorage());

const NEXT = ACCOUNTS.find(({ email }) => email === ADMIN_EMAIL)!;
const words = copy.settings.devicePhotos;
const nameOf = (variant: DevicePhotoVariant, { id, updated_at }: (typeof FEED_PHOTOS)[number]) => devicePhotoName({ variant, id, version: photoVersion(updated_at)! });
const THUMBNAILS = FEED_PHOTOS.map((photo) => nameOf("thumb", photo)).sort();
// One that the family link of the made-up batch shows.
const SHARED = FEED_PHOTOS.find(({ id }) => id === FAMILY_PHOTO_IDS[0])!;
const FAMILY_PICTURE = sharedImagePath(SHARED.id, "thumb", photoVersion(SHARED.updated_at));
const kept = async (page: Page, member: string) => (await photosKept(page))[member]?.sort();

async function seenByMember(page: Page): Promise<void> {
  await seeAll(page, MEMBER_PATHS.feed);
  // The first visit of all is not wholly the service worker's, so what it missed is kept on the next.
  await seeAll(page, MEMBER_PATHS.feed);
  await expect.poll(() => kept(page, MEMBER.id)).toEqual(THUMBNAILS);
}

async function signOut(page: Page): Promise<void> {
  await page.goto(settingsAddress("account"));
  await live(page);
  await page.getByRole("button", { name: copy.signOut }).click();
  await expect(page.locator("[data-home]")).toBeVisible();
}

test("a second visit asks for no photograph, and one opened before opens at once", async ({ memberPage: page }) => {
  await seenByMember(page);
  expect(await askedFor(() => seeAll(page, MEMBER_PATHS.feed))).toEqual([]);

  const opened = FEED_PHOTOS[4]!;
  await timeToPhoto(page, opened.id);
  await expect.poll(() => kept(page, MEMBER.id)).toContain(nameOf("display", opened));
  // The ones before and after it are fetched ahead, and are kept as well.
  for (const neighbour of [FEED_PHOTOS[3]!, FEED_PHOTOS[5]!]) await expect.poll(() => kept(page, MEMBER.id)).toContain(nameOf("display", neighbour));

  await seeAll(page, MEMBER_PATHS.feed);
  let took = Infinity;
  const asked = await askedFor(async () => {
    took = await timeToPhoto(page, opened.id);
  });
  expect(asked).toEqual([]);
  expect(took).toBeLessThan(RESPONDS_WITHIN_MS);
});

test("the full-size copy a member zooms into is loaded and never kept, by the app or by the browser", async ({ memberPage: page }) => {
  await seenByMember(page);
  const opened = FEED_PHOTOS[4]!;
  const viewer = await openInViewer(page, MEMBER_PATHS.feed, opened.id);
  for (let press = 0; press < FULL_SIZE_PAST; press += 1) await viewer.getByRole("button", { name: copy.archive.zoomIn }).click();
  const fullSize = photoImagePath(opened.id, "master", photoVersion(opened.updated_at));
  const picture = openPhoto(page).locator(`img[src="${fullSize}"]`);
  await expect.poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => kept(page, MEMBER.id)).toContain(nameOf("display", opened));
  expect(JSON.stringify(await everythingKept(page))).not.toContain("master");
  // Nor did the browser keep it for itself: asked for again, it has to come from the server again.
  const again = () => page.evaluate(async (path) => void (await (await fetch(path)).blob()), fullSize);
  expect(await askedFor(again)).toEqual([opened.id]);
});

test("a photograph that the server no longer has leaves the phone, by its page or by its picture, and the others stay", async ({ memberPage: page }) => {
  await seenByMember(page);
  const GONE = "00000000-0000-4000-8000-00000000dead";
  const copies = (["thumb", "display"] as const).map((variant) => devicePhotoName({ variant, id: GONE, version: "1" }));
  const keepCopies = () =>
    page.evaluate(async ([store, ...names]) => {
      const cache = await caches.open(store!);
      for (const name of names) await cache.put(name, new Response("a picture"));
    }, [DEVICE_PHOTO_CACHES + MEMBER.id, ...copies]);

  await keepCopies();
  expect(await kept(page, MEMBER.id)).toEqual([...copies, ...THUMBNAILS].sort());
  await page.goto(`/photo/${GONE}`);
  await expect(heading(page, copy.notFound)).toBeVisible();
  await expect.poll(() => kept(page, MEMBER.id)).toEqual(THUMBNAILS);

  await keepCopies();
  expect(await page.evaluate(async (path) => (await fetch(path)).status, photoImagePath(GONE, "display", "2"))).toBe(404);
  await expect.poll(() => kept(page, MEMBER.id)).toEqual(THUMBNAILS);
});

test("after a sign-out nothing of the member's is left, for the browser's Back button or for the next member", async ({ memberPage: page, context }) => {
  await seenByMember(page);
  await signOut(page);
  expect(await photosKept(page)).toEqual({});

  await page.goBack();
  await expect(heading(page, copy.login.title)).toBeVisible();
  expect(await photosKept(page)).toEqual({});

  await signIn(context, NEXT.email);
  const asked = await askedFor(() => seeAll(page, MEMBER_PATHS.feed));
  expect([...new Set(asked)].sort()).toEqual(FEED_PHOTOS.map(({ id }) => id).sort());
  expect(Object.keys(await photosKept(page))).toEqual([NEXT.id]);
});

test("when the member changes with no sign-out, the first one's photographs go and are never shown to the second", async ({ memberPage: page, context }) => {
  await seenByMember(page);
  await context.clearCookies();
  await signIn(context, NEXT.email);
  await page.goto(MEMBER_PATHS.settings);
  await expect.poll(async () => Object.keys(await photosKept(page))).toEqual([NEXT.id]);
  const asked = await askedFor(() => seeAll(page, MEMBER_PATHS.feed));
  expect([...new Set(asked)].sort()).toEqual(FEED_PHOTOS.map(({ id }) => id).sort());
});

test("a session that ended by itself leaves nothing once the home page opens", async ({ memberPage: page, context }) => {
  await seenByMember(page);
  await context.clearCookies();
  await page.goto("/");
  await expect.poll(() => photosKept(page)).toEqual({});
});

// Safari's engine fetches past Playwright's routes once a service worker runs, so a test like the one above used to load the real
// bot check, and failed whenever Cloudflare had a bad moment.
test("with the service worker running, a page still reaches nothing outside this computer", async ({ memberPage: page, context }) => {
  await page.goto(MEMBER_PATHS.feed);
  await workerReady(page);
  await context.clearCookies();
  const answered: string[] = [];
  page.on("response", (response) => void (response.url().startsWith(BOT_CHECK) && answered.push(response.url())));
  const stopped = page.waitForEvent("requestfailed", (request) => request.url().startsWith(BOT_CHECK));
  await page.goto("/");
  await stopped;
  expect(answered).toEqual([]);
});

test("switched off in Settings, nothing is kept, and switched on again it is", async ({ memberPage: page, picture }) => {
  await seenByMember(page);
  await page.goto(settingsAddress("device-photos"));
  await live(page);
  const theSwitch = page.getByRole("switch", { name: words.keep });
  const status = page.getByText(words.none);
  await expect(page.getByText(words.used(FEED_PHOTOS.length, Math.round((FEED_PHOTOS.length * picture.length) / (1024 * 1024))))).toBeVisible();

  await page.getByText(words.keep).click();
  await expect(theSwitch).not.toBeChecked();
  await expect(status).toBeVisible();
  const asked = await askedFor(() => seeAll(page, MEMBER_PATHS.feed));
  expect(new Set(asked).size).toBe(FEED_PHOTOS.length);
  expect(await photosKept(page)).toEqual({});

  await page.goto(settingsAddress("device-photos"));
  await live(page);
  await expect(theSwitch).not.toBeChecked();
  await page.getByText(words.keep).click();
  await expect(theSwitch).toBeChecked();
  await seeAll(page, MEMBER_PATHS.feed);
  await expect.poll(() => kept(page, MEMBER.id)).toEqual(THUMBNAILS);

  await page.goto(settingsAddress("device-photos"));
  await live(page);
  await page.getByRole("button", { name: words.remove }).click();
  await expect(status).toBeVisible();
  expect(await photosKept(page)).toEqual({ [MEMBER.id]: [] });
});

test("the limits hold, the oldest going first", async ({ memberPage: page }) => {
  await page.goto(settingsAddress("device-photos"));
  await live(page);
  await workerReady(page);
  await expect.poll(() => photosKept(page)).toEqual({ [MEMBER.id]: [] });
  const over = 20;
  for (const [variant, limit] of Object.entries(DEVICE_PHOTO_LIMITS) as [DevicePhotoVariant, number][]) {
    const names = Array.from({ length: limit + over }, (_, index) =>
      devicePhotoName({ variant, id: `00000009-0000-4000-8000-${String(index).padStart(12, "0")}`, version: "1" }),
    );
    await page.evaluate(
      async ({ store, names, by }) => {
        const cache = await caches.open(store);
        for (const name of names) await cache.put(name, new Response("x", { headers: { "content-length": "1", "x-kept-at": String(Date.now()), [by]: "someone" } }));
      },
      { store: DEVICE_PHOTO_CACHES + MEMBER.id, names, by: DEVICE_PHOTO_BY },
    );
    await page.reload();
    await workerReady(page);
    await expect.poll(async () => (await kept(page, MEMBER.id))?.filter((name) => names.includes(name))).toEqual(names.slice(over).sort());
  }
});

test("only thumbnails and screen-size copies are kept: no page, outline, list, original or family photograph", async ({ memberPage: page, context, baseURL }) => {
  await seenByMember(page);
  for (const path of [MEMBER_PATHS.me, MEMBER_PATHS.settings, MEMBER_PATHS.notifications, `/batch/${MEMBER.passout_year}`, `/photo/${FEED_PHOTOS[1]!.id}`]) {
    await page.goto(path);
    await live(page);
  }
  await page.evaluate(async (id) => void (await (await fetch(`/api/v1/photos/${id}/image/master`)).blob()), FEED_PHOTOS[1]!.id);
  await expect.poll(() => kept(page, MEMBER.id)).toContain(nameOf("display", FEED_PHOTOS[1]!));
  await context.addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL! }]);
  const family = await page.evaluate(async (path) => (await fetch(path)).status, FAMILY_PICTURE);
  expect(family).toBe(200);
  const { [`${DEVICE_PHOTO_CACHES}${MEMBER.id}`]: photographs, ...others } = await everythingKept(page);
  for (const name of photographs!) expect(name).toMatch(/^\/device-photos\/(thumb|display)\//);
  expect(Object.keys(others)).toHaveLength(1);
  for (const name of Object.values(others)[0]!) expect(name).toMatch(/^\/(fonts\/[\w-]+\.woff2|[\w-]+\.(png|svg|ico|webmanifest))$/);
});

// The browser's own cache is out of a page's reach, so no member photograph may ever enter it, and what older versions of the app
// left there is cleared. Playwright's usual browsers have no such cache on disk, so this one is started with a folder.
// WebKit for Linux, which CI runs, does not empty its cache for any answer. Apple's, which every iPhone has, does, and so does
// Chromium. So on CI this proves only that Safari's engine was asked; run on a Mac, it proves that the copies are gone.
const emptiesWhenAsked = (browserName: string) => !(browserName === "webkit" && process.platform === "linux");

test("the browser's own cache holds no member photograph, and is emptied once of what older versions left", async ({ playwright, browserName, baseURL }, testInfo) => {
  const context = await playwright[browserName].launchPersistentContext(testInfo.outputPath("profile"), { baseURL, serviceWorkers: "allow" });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    // The cache is looked into from a plain file, which has no script and no service worker to answer in its place. The worker is
    // sent away from there too: a page of the app that is still starting would bring it straight back.
    const lookFromOutside = async () => {
      await page.goto("/icon.svg");
      await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())?.unregister()));
      await page.goto("/icon.svg");
      expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
    };
    // A family photograph is the one kind the browser may still keep, so it stands in for the year-long copies of before, and
    // shows that a copy would be seen if there were one.
    const leaveACopy = async () => {
      await page.evaluate(async (path) => void (await (await fetch(path)).blob()), FAMILY_PICTURE);
      await expect.poll(() => inBrowserCache(page, FAMILY_PICTURE)).toBe(true);
    };
    await signIn(context, MEMBER_EMAIL);
    const openFamilyLink = () => context.addCookies([{ name: SHARE_COOKIE, value: FAMILY_HASH, url: baseURL! }]);
    await openFamilyLink();
    await page.goto("/icon.svg");
    await leaveACopy();

    await seenByMember(page);
    await expect.poll(() => page.evaluate((name) => localStorage.getItem(name), OLD_COPIES_CLEARED)).not.toBeNull();
    await lookFromOutside();
    expect(await inBrowserCache(page, FAMILY_PICTURE)).toBe(!emptiesWhenAsked(browserName));
    expect(await kept(page, MEMBER.id)).toEqual(THUMBNAILS);

    // A browser's very first visit fetches photographs with no service worker, straight past the store.
    const addresses = FEED_PHOTOS.slice(0, 3).map((photo) => photoImagePath(photo.id, "thumb", photoVersion(photo.updated_at)));
    const readWhole = async (paths: string[]) => {
      const answers = await Promise.all(paths.map((path) => fetch(path)));
      return Promise.all(answers.map(async (answer) => answer.ok && (await answer.blob()).size > 0));
    };
    expect(await page.evaluate(readWhole, addresses)).toEqual([true, true, true]);

    await signOut(page);
    expect(await photosKept(page)).toEqual({});
    await lookFromOutside();
    // The family link that was open went with the sign-out.
    expect((await context.cookies()).map(({ name }) => name)).not.toContain(SHARE_COOKIE);
    await openFamilyLink();
    await leaveACopy();
    for (const address of addresses) expect(await inBrowserCache(page, address), address).toBe(false);
  } finally {
    await context.close();
  }
});
