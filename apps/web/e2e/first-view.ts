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

/** Opens home at this size and checks that the whole sign-in button can be seen where the page starts. Gives back the button. */
export async function signInIsInFirstView(page: Page, { width, height }: { width: number; height: number }): Promise<Locator> {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.evaluate("document.fonts.ready");
  const button = page.locator("[data-home]").getByRole("button", { name: copy.login.continue });
  await expect(button).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY), "scrolled").toBe(0);
  return button;
}
