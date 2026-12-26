import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { expect, live, test } from "./member.ts";
import { changeCity, settingsAddress } from "./settings.ts";

// The short messages at the top of the screen, such as "Profile updated". They cover nothing a member may want to press meanwhile.

const message = (page: Page, words: string) => page.locator("[data-sonner-toast]").filter({ hasText: words });
const box = async (one: Locator) => (await one.boundingBox())!;

async function save(page: Page): Promise<Locator> {
  await page.goto(settingsAddress("profile"));
  await changeCity(page);
  await page.getByRole("button", { name: copy.profile.save, exact: true }).click();
  const updated = message(page, copy.profile.updated);
  await expect(updated).toBeVisible();
  // It slides in.
  await expect(updated).toHaveAttribute("data-mounted", "true");
  await updated.evaluate((one) => Promise.all(one.getAnimations().map((each) => each.finished)));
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
