import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { addButton, chooseFrom, openAndAdd, post, uploadSheet } from "./adding.ts";
import { expect, live, test } from "./member.ts";
import { standInForBotCheck } from "./stand-ins.ts";
import { standInForUploads } from "./upload-route.ts";

// A send that loses its line halfway, in a real browser: resizing, handing out bot checks, sending and waiting are the app's own. Only
// Cloudflare's widget and the route at the other end are stand-ins.

const NAMES = ["one.jpg", "two.jpg", "three.jpg", "four.jpg"];

/** Posts four photographs, and opens the sheet again to follow them. */
async function chooseAndPost(page: Page, picture: Buffer) {
  const sheet = await openAndAdd(page, NAMES, picture, MEMBER_PATHS.me);
  await post(sheet, NAMES.length);
  await addButton(page).click();
  return sheet;
}

test("aeroplane mode halfway through an upload ends with each photograph added exactly once", async ({ memberPage: page, context, picture }) => {
  // When the line goes, one photograph is added, one is saved with its answer still to come, one never arrives and one is not yet sent.
  const server = await standInForUploads(page, { "two.jpg": "savedUnanswered", "three.jpg": "lost" });
  await standInForBotCheck(page);
  const sheet = await chooseAndPost(page, picture);
  await expect(sheet.getByText(copy.upload.progress(1, 4))).toBeVisible();
  await expect.poll(() => server.received.length).toBe(3);

  await context.setOffline(true);
  await expect(sheet.getByText(copy.status.offlineUnsent(3))).toBeVisible();
  await expect(sheet.getByRole("button", { name: copy.upload.waitingForLine })).toBeDisabled();
  expect(server.received).toHaveLength(3);

  await context.setOffline(false);
  await expect(sheet.getByText(copy.upload.addedManyArchive(4))).toBeVisible();
  expect(server.saved()).toEqual([...NAMES].sort());
  expect(server.received).toHaveLength(6);
  const distinct = (field: "key" | "post" | "position" | "token") => new Set(server.received.map((photo) => photo[field])).size;
  expect({ key: distinct("key"), post: distinct("post"), position: distinct("position"), token: distinct("token") }).toEqual({ key: 4, post: 1, position: 4, token: 6 });
});

test("a photograph this browser cannot open has no broken picture, and gets its explanation and no Retry", async ({ memberPage: page }) => {
  await standInForBotCheck(page);
  await page.goto(MEMBER_PATHS.me);
  await live(page);
  // Not a picture at all, so WebKit, which does open HEIC, cannot open it either.
  await chooseFrom(page, addButton(page), [{ name: "from-an-iphone.heic", mimeType: "image/heic", buffer: Buffer.from("made up") }]);
  const sheet = uploadSheet(page);
  await expect(sheet.locator("[data-no-preview]")).toBeVisible();
  await expect(sheet.locator("li img")).toHaveCount(0);
  await post(sheet, 1);
  // The sheet is closed, so the band is what leads to the reason.
  await expect(page.getByText(copy.upload.leftOut(1))).toBeVisible();
  await page.getByRole("button", { name: copy.status.show, exact: true }).click();
  await expect(sheet.getByText(copy.upload.problem(1, copy.upload.heic))).toBeVisible();
  await expect(sheet.getByRole("button", { name: copy.upload.submit(0), exact: true })).toBeDisabled();
});

test("the band under the header says that the phone is offline, and goes when it is back", async ({ memberPage: page, context }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  const band = page.getByText(copy.status.offline, { exact: true });
  await expect(band).toHaveCount(0);
  await context.setOffline(true);
  await expect(band).toBeVisible();
  const [header, line] = [await page.locator("header").first().boundingBox(), await band.boundingBox()];
  expect(line!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await context.setOffline(false);
  await expect(band).toHaveCount(0);
});
