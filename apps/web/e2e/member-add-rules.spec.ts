import { copy } from "../content/copy/index.ts";
import { BOT_CHECK } from "../lib/bot-check.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { addButton, chooseFrom, openAndAdd, post, uploadSheet } from "./adding.ts";
import { EMPTY_BATCH, FEED_PHOTOS } from "./fake-data.ts";
import { expect, live, test } from "./member.ts";
import { standInForUploads } from "./upload-route.ts";

// Where the Add button is, where it leads and what it asks for. How it and the sheet lie on the screen is in member-add.spec.ts.

test("a member who chooses nothing is where they were, with no sheet", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await chooseFrom(page, addButton(page), []);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
  await expect(uploadSheet(page)).toHaveCount(0);
});

test("the Add button is nowhere else, and Me has no second one", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.me);
  await expect(addButton(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: copy.profile.addPhotograph })).toHaveCount(0);
  await expect(page.getByRole("link", { name: copy.profile.addPhotograph })).toHaveCount(1);
  for (const path of [MEMBER_PATHS.settings, MEMBER_PATHS.notifications, `/photo/${FEED_PHOTOS[1]!.id}`, "/directory", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(addButton(page), path).toHaveCount(0);
  }
});

test("the Add button in an empty batch leads to the same sheet, with that batch and a button for the photographs", async ({ memberPage: page, picture }) => {
  await page.goto(`/batch/${EMPTY_BATCH}`);
  await live(page);
  await page.getByRole("main").getByRole("link", { name: copy.profile.addPhotograph }).and(page.locator(":not([data-upload-fab])")).click();
  const sheet = uploadSheet(page);
  await expect(sheet.getByText(copy.upload.batchLine(String(EMPTY_BATCH)), { exact: true })).toBeVisible();
  await chooseFrom(page, sheet.getByRole("button", { name: copy.upload.pick }), [{ name: "one.jpg", mimeType: "image/jpeg", buffer: picture }]);
  await expect(sheet.locator("li img")).toHaveCount(1);
});

test("adding photographs never loads Cloudflare's bot check, nor waits for one", async ({ memberPage: page, picture }) => {
  const asked: string[] = [];
  page.on("request", (request) => void (request.url().startsWith(BOT_CHECK) && asked.push(request.url())));
  const server = await standInForUploads(page);
  await post(await openAndAdd(page, ["one.jpg", "two.jpg"], picture), 2);
  await expect.poll(() => server.saved()).toEqual(["one.jpg", "two.jpg"]);
  expect(asked).toEqual([]);
  await expect(page.locator("iframe")).toHaveCount(0);
});
