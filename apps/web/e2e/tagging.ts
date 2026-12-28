import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { FEED_PHOTOS } from "./fake-data.ts";

// The box a member tags a photograph with, in its details or on its own page, for the tests that use it.

// A batchmate's, with nobody tagged. The fake backend says 1188 is on every photograph already, and nobody has 1204.
export const PHOTO = FEED_PHOTOS[1]!;
export const box = (at: Page | Locator) => at.getByRole("textbox", { name: copy.photo.tagLabel });
export const button = (at: Page | Locator) => at.getByRole("button", { name: copy.photo.tag, exact: true });

export async function tag(at: Page | Locator, numbers: string): Promise<void> {
  await box(at).fill(numbers);
  await button(at).click();
}
