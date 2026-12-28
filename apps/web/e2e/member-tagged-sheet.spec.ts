import type { Page } from "@playwright/test";
import { FEED_PATH } from "@ajinkyans/core/client";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { accessibilityProblems } from "./axe.ts";
import { FEED_PHOTOS } from "./fake-data.ts";
import { settled } from "./look.ts";
import { expect, live, readOn, test } from "./member.ts";
import { box, button, PHOTO, tag } from "./tagging.ts";
import { onPhoto, openDetails } from "./viewer.ts";

// Tagging in a photograph's details in the real build, at every size: what was typed leaves the box, who is tagged stays above it, and
// the sheet still has no accessibility problem.

/** From now on the lists say this of the photograph, as the real database does once the tags are saved. */
const readAgainAs = (page: Page, tagged: string[]) =>
  page.route(`**${FEED_PATH}*`, async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    const body = JSON.parse(text, (_key, value) => (value?.id === PHOTO.id ? { ...value, tagged_usernames: tagged } : value)) as unknown;
    await route.fulfill({ response, json: body });
  });

test("a number that was tagged leaves the box and stays above it, and gets its name when the photograph is read again", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  // Its page of the list is then not the newest one, the only one the list itself reads again. A phone is soon there.
  await readOn(page, FEED_PHOTOS.length);
  await page.locator(`button[data-photo-id="${PHOTO.id}"]`).click();
  await onPhoto(page, PHOTO.id);
  const details = await openDetails(page);
  await expect(details.getByText(copy.photo.taggedNone)).toBeVisible();
  await tag(details, "1204, 1188");
  await expect(page.getByText(copy.photo.tagResult(["1204"], ["1188"]))).toBeVisible();
  await expect(box(details)).toHaveValue("");
  await expect(details.getByText(copy.photo.tagged(["1204"]), { exact: true })).toBeVisible();
  // The button is pale while it waits and its colours fade back, so they are looked at once nothing moves.
  await expect(button(details)).toBeEnabled();
  await settled(page);
  expect(await accessibilityProblems(page)).toEqual([]);

  await readAgainAs(page, ["1204", "Made Up Newcomer"]);
  await tag(details, "1300");
  await expect(details.getByText(copy.photo.tagged(["1204", "Made Up Newcomer"]), { exact: true })).toBeVisible();
  // Closed and opened again, it is still there. On a phone the menu's entry is under the short message until that goes.
  await page.goBack();
  await expect(details).toBeHidden();
  await expect((await openDetails(page)).getByText(copy.photo.tagged(["1204", "Made Up Newcomer"]), { exact: true })).toBeVisible();
});
