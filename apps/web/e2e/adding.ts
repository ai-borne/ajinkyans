import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { live } from "./member.ts";

// Adding photographs as a member does: the floating button, the sheet it opens over the page, and the button in it.

export const addButton = (page: Page): Locator => page.locator("a[data-upload-fab]");
export const uploadSheet = (page: Page): Locator => page.getByRole("dialog", { name: copy.upload.title, exact: true });

export async function openUpload(page: Page, path: string = MEMBER_PATHS.feed): Promise<Locator> {
  await page.goto(path);
  await live(page);
  await addButton(page).click();
  return uploadSheet(page);
}

export const choose = (sheet: Locator, names: readonly string[], picture: Buffer) =>
  sheet.locator('input[type="file"]').setInputFiles(names.map((name) => ({ name, mimeType: "image/jpeg", buffer: picture })));

export const send = (sheet: Locator) => sheet.getByRole("button", { name: copy.upload.submit, exact: true }).click();
