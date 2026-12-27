import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { addButton, openAndAdd, post, uploadSheet } from "./adding.ts";
import { expect, live, test } from "./member.ts";
import { changeCity, settingsAddress } from "./settings.ts";
import { standInForUploads } from "./upload-route.ts";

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

  async function uploaded(page: Page, picture: Buffer): Promise<Box> {
    await standInForUploads(page);
    await post(await openAndAdd(page, ["one.jpg"], picture), 1);
    return box(await settled(message(page, copy.upload.addedArchive)));
  }

  test("comes at the bottom, off the newest photographs, the header, the + button and the tabs", async ({ memberPage: page, picture }) => {
    const told = await uploaded(page, picture);
    const { width, height } = page.viewportSize()!;
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(told.y).toBeGreaterThan(height / 2);
    expect(told.x).toBeGreaterThanOrEqual(0);
    expect(told.x + told.width).toBeLessThanOrEqual(width);
    for (const other of [page.locator("main img").first(), page.locator(`[${PHOTO_BAR}]`), addButton(page)]) expect(apart(told, await box(other))).toBe(true);
    const tabs = page.getByRole("navigation", { name: copy.nav.tabsLabel }).filter({ visible: true });
    expect(apart(told, await box(tabs))).toBe(true);
  });

  // It stays for ten seconds, and the member goes on meanwhile. It never moves, so what comes after is held against where it was.
  test("is not in the way of Post, or of Save in Settings, for a member who goes on at once", async ({ memberPage: page, picture }) => {
    const told = await uploaded(page, picture);
    const sheet = await openAndAdd(page, ["two.jpg"], picture);
    await expect(uploadSheet(page)).toBeVisible();
    await sheet.evaluate((one) => Promise.all(one.getAnimations({ subtree: true }).map((each) => each.finished)));
    expect(apart(told, await box(sheet.getByRole("button", { name: copy.upload.submit(1), exact: true }))), "Post").toBe(true);
    await page.goto(settingsAddress("profile"));
    await changeCity(page);
    expect(apart(told, await box(page.getByRole("button", { name: copy.profile.save, exact: true }))), "Save").toBe(true);
  });
});
