import type { BrowserContext, Locator, Page } from "@playwright/test";
import { expect, live, tiles } from "./member.ts";

// What a screen in the tests' list of them is (e2e/screens.ts), and the steps several of them share.

export type Opened = { page: Page; picture: Buffer };
export type Screen = {
  name: string;
  path: string;
  /** Who is signed in: the made-up member unless said, and null for nobody. */
  as?: string | null;
  status?: number;
  /** Anything the browser needs before the address is opened. */
  before?: (context: BrowserContext, baseURL: string) => Promise<void>;
  ready: (opened: Opened) => Promise<void>;
};

export const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
export const button = (within: Page | Locator, name: string) => within.getByRole("button", { name, exact: true });
export const sheet = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
export const pictureShown = (image: Locator) => expect.poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

export async function photographsShown(page: Page) {
  await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
}

export const titled = (title: string) => async ({ page }: Opened) => expect(heading(page, title)).toBeVisible();

/** A sheet opened by a button on a page. */
export const sheetFrom = (opener: string, title: string) => async ({ page }: Opened) => {
  await live(page);
  await button(page, opener).click();
  await expect(sheet(page, title).getByRole("heading", { name: title })).toBeVisible();
};
