import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { uploadNews } from "../lib/upload-outcome.ts";
import { add, addButton, openAndAdd, post, uploadSheet } from "./adding.ts";
import { FEED_PHOTOS } from "./fake-data.ts";
import { doubleTheLetters } from "./look.ts";
import { expect, live, test, tiles } from "./member.ts";
import { changeCity, openProfile, settingsAddress } from "./settings.ts";
import { hold } from "./still.ts";
import { standInForUploads } from "./upload-route.ts";
import { viewerOf } from "./viewer.ts";

// The short messages at the top of the screen, such as "Profile updated", and the ones at the end of an upload, which come at the bottom.
// They cover nothing a member may want to press or look at meanwhile.

const message = (page: Page, words: string) => page.locator("[data-sonner-toast]").filter({ hasText: words });
const box = async (one: Locator) => (await one.boundingBox())!;

async function settled(one: Locator): Promise<Locator> {
  await expect(one).toBeVisible();
  // It slides in.
  await expect(one).toHaveAttribute("data-mounted", "true");
  await one.evaluate((shown) => Promise.all(shown.getAnimations().map((each) => each.finished)));
  return one;
}

async function save(page: Page): Promise<Locator> {
  await page.goto(settingsAddress("profile"));
  await changeCity(page);
  await page.getByRole("button", { name: copy.profile.save, exact: true }).click();
  const updated = await settled(message(page, copy.profile.updated));
  // In Settings the header goes by with the page. A message is hardest to place with it in full view.
  await page.evaluate(() => window.scrollTo(0, 0));
  return updated;
}

test("a toast shows, with its own styles", async ({ memberPage: page }) => {
  await page.route("**/rest/v1/photo_likes**", (route) => route.abort());
  await page.goto(MEMBER_PATHS.feed);
  // The first one is still waiting for review, so it has no Like.
  const tile = page.locator(`button[data-photo-id="${FEED_PHOTOS[1]!.id}"]`);
  await live(page);
  await tile.click();
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${copy.likes.like}`) }).click();
  await expect(page.getByText(copy.likes.failed)).toBeVisible();
  // The toasts bring their styles as an inline style element; without them the list would sit in the page's flow.
  await expect(page.locator("[data-sonner-toaster]")).toHaveCSS("position", "fixed");
});

test("a message comes under the header, so every tab and button there can still be pressed", async ({ memberPage: page }) => {
  const updated = await box(await save(page));
  const header = await box(page.locator(`[${PHOTO_BAR}]`));
  expect(updated.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(updated.y - (header.y + header.height), "close under it").toBeLessThanOrEqual(24);
  expect(updated.x).toBeGreaterThanOrEqual(0);
  expect(updated.x + updated.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("the band under the header is not covered either", async ({ memberPage: page }) => {
  const updated = await save(page);
  await page.context().setOffline(true);
  const band = page.getByText(copy.status.offline, { exact: true });
  await expect(band).toBeVisible();
  const under = async () => (await box(updated)).y - ((await box(band)).y + (await box(band)).height);
  await expect.poll(under).toBeGreaterThanOrEqual(0);
});

test("over an open sheet a message stays at the top, clear of the sheet's own title and close button", async ({ memberPage: page }) => {
  await save(page);
  const room = () => page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.height = "var(--message-room)";
    const { height } = probe.getBoundingClientRect();
    probe.remove();
    return height;
  });
  expect(await room()).toBeGreaterThan(48);
  await page.goto(settingsAddress("account"));
  await live(page);
  await page.getByRole("button", { name: copy.settings.deleteAccount.open }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await room()).toBeLessThanOrEqual(16);
});

test.describe("the message at the end of an upload", () => {
  type Box = Awaited<ReturnType<typeof box>>;
  const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  // What Sunil approved, in the ordinary words: as tall as the + button, and as far from the bottom of a phone's or a wide screen.
  const APPROVED = { height: 56, phone: 72, wide: 32 };
  const SMALLEST_WORDS = 15;

  const tabs = (page: Page) => page.getByRole("navigation", { name: copy.nav.tabsLabel }).filter({ visible: true });

  /** Nothing the member may press or want to look at lies under it, and all of it is on the screen. */
  async function clearOfAll(page: Page, told: Box) {
    const { width, height } = page.viewportSize()!;
    expect(told.x).toBeGreaterThanOrEqual(0);
    expect(told.x + told.width).toBeLessThanOrEqual(width);
    expect(told.y + told.height).toBeLessThanOrEqual(height);
    const others = { "the newest photograph": page.locator("main img").first(), "the header": page.locator(`[${PHOTO_BAR}]`), "the + button": addButton(page), "the tabs": tabs(page) };
    for (const [name, other] of Object.entries(others)) expect(apart(told, await box(other)), name).toBe(true);
  }

  /** A press in the middle of it would reach it, and not something that lies over it. */
  const inReach = (one: Locator) =>
    one.evaluate((control) => {
      const { x, y, width, height } = control.getBoundingClientRect();
      return control.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });

  async function uploaded(page: Page, picture: Buffer, answer?: object): Promise<void> {
    await standInForUploads(page);
    if (answer) await page.route("**/api/v1/uploads", (route) => route.fulfill({ json: { id: crypto.randomUUID(), moderation: "clear", ...answer } }));
    await post(await openAndAdd(page, ["one.jpg"], picture), 1);
  }

  /** An upload that ends only when the test says so, for a member who is somewhere else by then. */
  async function uploading(page: Page, picture: Buffer): Promise<() => void> {
    await standInForUploads(page);
    const end = await hold(page, "**/api/v1/uploads");
    await post(await openAndAdd(page, ["one.jpg"], picture), 1);
    return end;
  }

  test("is a slim bar at the bottom, level with the + button, off the newest photographs, the header, the + button and the tabs", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture);
    const told = await box(await settled(message(page, copy.upload.added)));
    const { width, height } = page.viewportSize()!;
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await clearOfAll(page, told);
    expect(told.height).toBeLessThanOrEqual(APPROVED.height);
    expect(height - told.y - told.height).toBeCloseTo(width < 768 ? APPROVED.phone : APPROVED.wide, 0);
    const add = await box(addButton(page));
    expect(told.y, "level with the + button").toBeCloseTo(add.y, 0);
  });

  // Another computer draws the same letters a little wider, and the row on the smallest phone has little to spare.
  for (const count of [1, 12]) {
    test(`keeps to its one row in slightly wider letters, for ${count} added`, async ({ memberPage: page, picture }) => {
      await standInForUploads(page);
      await post(await openAndAdd(page, Array.from({ length: count }, (_, index) => `${index}.jpg`), picture), count);
      await page.addStyleTag({ content: "[data-sonner-toast] { letter-spacing: 0.5px }" });
      const told = await box(await settled(message(page, uploadNews(Array(count).fill({ moderation: "clear" })).join(" "))));
      await clearOfAll(page, told);
      expect(told.height).toBeLessThanOrEqual(APPROVED.height);
    });
  }

  test("grows upwards for the words about an admin, which are no smaller than the app's smallest", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture, { moderation: "quarantined" });
    const held = await settled(message(page, copy.upload.news.held));
    const told = await box(held);
    await clearOfAll(page, told);
    expect(told.height).toBeLessThanOrEqual(1.5 * APPROVED.height);
    expect(await held.getByRole("button").allTextContents()).toEqual([copy.upload.view]);
    for (const part of [held.locator("[data-title]"), held.getByRole("button")]) {
      expect(await part.evaluate((words) => parseFloat(getComputedStyle(words).fontSize))).toBeGreaterThanOrEqual(SMALLEST_WORDS);
    }
  });

  test("stands under the one about school numbers, so that both can be read", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture, { tagsNotSaved: true });
    const both = [await settled(message(page, copy.upload.added)), await settled(message(page, copy.upload.tagsNotSaved))];
    const [added, notSaved] = [await box(both[0]!), await box(both[1]!)];
    expect(apart(added, notSaved)).toBe(true);
    expect(notSaved.y).toBeLessThan(added.y);
    for (const one of both) {
      await clearOfAll(page, await box(one));
      await expect(one).toHaveCSS("opacity", "1");
      expect(await inReach(one)).toBe(true);
    }
  });

  test("breaks no word and covers nothing with letters twice as large", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture);
    const told = await settled(message(page, copy.upload.added));
    await doubleTheLetters(page);
    await clearOfAll(page, await box(told));
    const broken = await told.evaluate((shown) => {
      const words = document.createTreeWalker(shown, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (words.nextNode()) {
        for (const { 0: word, index } of words.currentNode.textContent!.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(words.currentNode, index);
          range.setEnd(words.currentNode, index + word.length);
          if (range.getClientRects().length > 1) found.push(word);
        }
      }
      return found;
    });
    expect(broken).toEqual([]);
  });

  // It stays for ten seconds, and the member goes on meanwhile.
  test("is gone when the upload window opens, so Post can be pressed", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture);
    const told = await settled(message(page, copy.upload.added));
    const sheet = await add(page, ["two.jpg"], picture);
    await expect(uploadSheet(page)).toBeVisible();
    await expect(told).toHaveCount(0);
    await sheet.evaluate((one) => Promise.all(one.getAnimations({ subtree: true }).map((each) => each.finished)));
    expect(await inReach(sheet.getByRole("button", { name: copy.upload.submit(1), exact: true }))).toBe(true);
  });

  test("is gone when the member goes to Settings, so Save can be pressed", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture);
    const told = await settled(message(page, copy.upload.added));
    await openProfile(page);
    await expect(told).toHaveCount(0);
    await changeCity(page);
    expect(await inReach(page.getByRole("button", { name: copy.profile.save, exact: true }))).toBe(true);
  });

  test("comes above the bar with Save when that is there already, also when the bar says what went wrong", async ({ memberPage: page, picture }) => {
    const end = await uploading(page, picture);
    await openProfile(page);
    await changeCity(page);
    const save = page.getByRole("button", { name: copy.profile.save, exact: true });
    const bar = page.locator("form > div").filter({ has: save });
    end();
    const told = await settled(message(page, copy.upload.added));
    expect(apart(await box(told), await box(bar))).toBe(true);
    const before = (await box(bar)).height;
    await page.getByLabel(copy.profile.username).fill("");
    await page.locator("form").evaluate((form: HTMLFormElement) => (form.noValidate = true));
    await save.click();
    await expect(bar.getByRole("alert")).toBeVisible();
    expect((await box(bar)).height).toBeGreaterThan(before);
    // It rises with the bar, in the next frame.
    await expect.poll(async () => apart(await box(told), await box(bar))).toBe(true);
    expect(await inReach(save)).toBe(true);
  });

  test("comes at the top over an open photograph, clear of its buttons", async ({ memberPage: page, picture }) => {
    const end = await uploading(page, picture);
    await tiles(page).nth(1).click();
    const viewer = viewerOf(page);
    await expect(viewer).toBeVisible();
    end();
    const told = await box(await settled(message(page, copy.upload.added)));
    expect(told.y + told.height).toBeLessThan(page.viewportSize()!.height / 2);
    for (const button of await viewer.getByRole("button").filter({ visible: true }).all()) expect(apart(told, await box(button)), await button.innerText()).toBe(true);
  });

  test("goes with a swipe down", async ({ memberPage: page, picture }) => {
    await uploaded(page, picture);
    const told = await settled(message(page, copy.upload.added));
    const words = await box(told.locator("[data-title]"));
    await page.mouse.move(words.x + 8, words.y + 4);
    await page.mouse.down();
    await page.mouse.move(words.x + 8, words.y + 30, { steps: 4 });
    await page.mouse.move(words.x + 8, words.y + 70, { steps: 4 });
    await page.mouse.up();
    await expect(told).toHaveCount(0);
  });

  test("does not move for a member who asks for less motion", async ({ memberPage: page, picture }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await uploaded(page, picture);
    const told = message(page, copy.upload.added);
    await expect(told).toBeVisible();
    expect(await told.evaluate((shown) => shown.getAnimations().length)).toBe(0);
    await expect(told).toHaveCSS("transition-property", "none");
  });
});
