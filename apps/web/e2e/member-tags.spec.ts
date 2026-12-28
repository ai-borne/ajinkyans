import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { expect, live, test } from "./member.ts";
import { box, button, PHOTO, tag } from "./tagging.ts";

// Tagging on a photograph's own page in the real build, and the notice to the member tagged. In a photograph's details it is in
// member-tagged-sheet.spec.ts, which runs at every size.

test("the photograph's own page keeps it above the box too", async ({ memberPage: page }) => {
  await page.goto(`/photo/${PHOTO.id}`);
  await live(page);
  await tag(page, "1204");
  await expect(box(page)).toHaveValue("");
  await expect(page.getByText(copy.photo.tagged(["1204"]), { exact: true })).toBeVisible();
});

test("a tag that was refused stays in the box, and is not said to be there", async ({ memberPage: page }) => {
  await page.goto(`/photo/${PHOTO.id}`);
  await live(page);
  await tag(page, "not a number");
  await expect(button(page)).toBeEnabled();
  await expect(box(page)).toHaveValue("not a number");
  await expect(page.getByText(copy.photo.taggedNone)).toBeVisible();
});

test("the notice names who tagged the member, and opens the photograph", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.notifications);
  await live(page);
  await expect(page.getByText(copy.notices.tagged(PHOTO.uploader_username), { exact: true })).toBeVisible();
  await page.getByRole("link", { name: copy.notices.open }).click();
  await expect(page).toHaveURL(new RegExp(`/photo/${PHOTO.id}$`));
  // Nothing there opens a window outside the app, which on a phone has no way back.
  await expect(page.getByRole("heading", { level: 2, name: copy.photo.details })).toBeVisible();
  await expect(page.locator("main a[target=_blank]")).toHaveCount(0);
});
