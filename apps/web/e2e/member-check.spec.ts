import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { addButton, openCheck, postUntilCheck } from "./adding.ts";
import { avatar, expect, tab, test } from "./member.ts";
import { standInForBotCheck } from "./stand-ins.ts";
import { hold } from "./still.ts";
import { standInForUploads } from "./upload-route.ts";

// The rare check for a member who has added a great many photographs. It used to float over the Add button, for everyone.

test("over the limit the check is in the upload sheet and nowhere else, and once it is passed the rest go on", async ({ memberPage: page, picture }) => {
  await standInForBotCheck(page);
  const server = await standInForUploads(page, {}, { limit: 1 });
  const answer = await hold(page, "**/api/v1/uploads/check");
  await postUntilCheck(page, picture);

  const band = page.getByText(copy.status.check, { exact: true });
  for (const place of [tab(page, copy.nav.me), avatar(page), tab(page, copy.nav.feed)]) {
    await place.click();
    await expect(place).toHaveAttribute("aria-current", "page");
    await expect(band).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  }
  // Nothing lies over it: a trial click is refused where something else would get it.
  await addButton(page).click({ trial: true });
  await expect(page).toHaveURL((url) => url.pathname === MEMBER_PATHS.feed);

  const sheet = await openCheck(page);
  await expect(sheet.getByText(copy.upload.check)).toBeInViewport();
  await expect(sheet.locator("iframe")).toBeInViewport();
  await expect(page.locator("iframe")).toHaveCount(1);
  expect(server.saved()).toHaveLength(1);

  answer();
  await expect(sheet.getByText(copy.upload.addedManyArchive(3))).toBeVisible();
  expect(server.saved()).toEqual(["one.jpg", "three.jpg", "two.jpg"]);
  expect(new Set(server.received.map(({ key }) => key)).size).toBe(3);
  expect(server.checksPassed()).toBe(1);
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(band).toHaveCount(0);
});
