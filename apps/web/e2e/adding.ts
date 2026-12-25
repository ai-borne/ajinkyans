import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { live } from "./member.ts";

// Adding photographs as a member does: the floating button leads straight to the photographs of the device, then come the sheet over the
// page and the Post button in it. The sheet closes at Post; pressing the floating button while photographs are on their way opens it again.

export const addButton = (page: Page): Locator => page.locator("a[data-upload-fab]");
export const uploadSheet = (page: Page): Locator => page.getByRole("dialog", { name: copy.upload.title, exact: true });

type Photograph = { name: string; mimeType: string; buffer: Buffer };
const jpegs = (names: readonly string[], buffer: Buffer): Photograph[] => names.map((name) => ({ name, mimeType: "image/jpeg", buffer }));

/** Presses whatever leads to the device's photographs, and chooses these. None is a member who changes their mind. */
export async function chooseFrom(page: Page, button: Locator, photographs: Photograph[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles(photographs);
}

export async function add(page: Page, names: readonly string[], picture: Buffer): Promise<Locator> {
  await chooseFrom(page, addButton(page), jpegs(names, picture));
  return uploadSheet(page);
}

export async function openAndAdd(page: Page, names: readonly string[], picture: Buffer, path: string = MEMBER_PATHS.feed): Promise<Locator> {
  await page.goto(path);
  await live(page);
  return add(page, names, picture);
}

/** Posts this many photographs, which closes the sheet. */
export async function post(sheet: Locator, count: number): Promise<void> {
  await sheet.getByRole("button", { name: copy.upload.submit(count), exact: true }).click();
  await sheet.waitFor({ state: "detached" });
}
