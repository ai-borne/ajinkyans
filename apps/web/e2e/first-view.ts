import { SIGN_IN_PROVIDERS } from "@ajinkyans/core";
import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { expect } from "./policy-reports.ts";

// The home page as it first shows, before anyone scrolls, at a small phone, an upright tablet and a laptop.
export const FIRST_VIEWS = [
  { width: 360, height: 640, beside: false },
  { width: 412, height: 915, beside: false },
  { width: 820, height: 1180, beside: false },
  { width: 1366, height: 768, beside: true },
] as const;

/** Opens home at this size and checks that every sign-in button can be seen whole where the page starts, all of one size. Gives them back. */
export async function signInIsInFirstView(page: Page, { width, height }: { width: number; height: number }): Promise<Locator[]> {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.evaluate("document.fonts.ready");
  const buttons = SIGN_IN_PROVIDERS.map((provider) => page.locator("[data-home]").getByRole("button", { name: copy.login.continue[provider] }));
  for (const button of buttons) await expect(button).toBeInViewport({ ratio: 1 });
  const sizes = await Promise.all(buttons.map(async (button) => (await button.boundingBox())!));
  // Apple asks that its button be no smaller than any other. 44 is the least a finger needs.
  for (const size of sizes) expect(size).toMatchObject({ width: sizes[0]!.width, height: sizes[0]!.height });
  expect(sizes[0]!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => window.scrollY), "scrolled").toBe(0);
  return buttons;
}
