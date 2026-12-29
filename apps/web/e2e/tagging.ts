import type { Locator, Page } from "@playwright/test";
import { FEED_PATH } from "@ajinkyans/core/client";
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

export const cross = (at: Page | Locator, name: string) => at.getByRole("button", { name: copy.photo.removeTag(name), exact: true });

type Listed = { id?: string; tagged_usernames?: readonly string[]; photos?: NonNullable<Listed>[] } | null;

/** From now on the lists say this of the photograph, and its post names whoever is on any of its photographs, as the real database does. */
export function readAgainAs(page: Page, photoId: string, tagged: readonly string[]) {
  const asSaved = (_key: string, value: Listed) => {
    if (value?.id === photoId) return { ...value, tagged_usernames: tagged };
    if (!value?.photos?.some(({ id }) => id === photoId)) return value;
    return { ...value, tagged_usernames: [...new Set(value.photos.flatMap((photo) => photo.tagged_usernames ?? []))].sort() };
  };
  return page.route(`**${FEED_PATH}*`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: JSON.parse(await response.text(), asSaved) as unknown });
  });
}

/** From now on the member may remove these, whatever the fake backend would say. */
export const mayRemove = (page: Page, tags: readonly { id: string; name: string; own: boolean }[]) =>
  page.route("**/rest/v1/rpc/removable_tags", async (route) => route.fulfill({ response: await route.fetch(), json: tags }));
