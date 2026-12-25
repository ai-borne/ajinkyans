import type { BrowserContext, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { choose, openUpload, send } from "./adding.ts";
import { ACCOUNTS, ADMIN_EMAIL } from "./fake-accounts.ts";
import { MEMBER_EMAIL } from "./fake-data.ts";
import { expect, live, signIn, test } from "./member.ts";
import { standInForBotCheck } from "./stand-ins.ts";
import { standInForUploads } from "./upload-route.ts";

// Closing the app halfway through an upload, in a real browser with its own database and locks: the rest is sent at the next opening,
// once, and only ever by the member whose photographs they are. Only Cloudflare's widget and the route at the other end are stand-ins.

const NAMES = ["one.jpg", "two.jpg", "three.jpg", "four.jpg"];
const NEXT = ACCOUNTS.find(({ email }) => email === ADMIN_EMAIL)!;
const CAPTION = "Made up, by the well";

/** Long enough for an upload that should not happen to have begun: the bot check comes after the page has painted. */
const aWhile = (page: Page) => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1500)));

async function openApp(context: BrowserContext, path: string = MEMBER_PATHS.feed): Promise<Page> {
  const page = await context.newPage();
  await page.goto(path);
  await live(page);
  return page;
}

/** Sends four with a caption. When the page is closed one is added, two are on their way, the last has not begun, and all are kept. */
async function closeHalfway(page: Page, context: BrowserContext, picture: Buffer) {
  await standInForBotCheck(context);
  const server = await standInForUploads(context, { "two.jpg": "savedUnanswered", "three.jpg": "lost" });
  const sheet = await openUpload(page);
  await choose(sheet, NAMES, picture);
  await sheet.getByText(copy.upload.details).click();
  await sheet.getByRole("textbox", { name: copy.upload.note }).fill(CAPTION);
  await send(sheet);
  await expect(sheet.getByText(copy.upload.progress(1, 4))).toBeVisible();
  await expect(sheet.getByText(copy.upload.mayLeave)).toBeVisible();
  await expect.poll(() => server.received.length).toBe(3);
  await page.close();
  return server;
}

test("the rest arrives at the next opening, once, in the post it was meant for, with fresh bot checks", async ({ memberPage, context, picture }) => {
  const server = await closeHalfway(memberPage, context, picture);
  const before = server.received.length;
  const page = await openApp(context);
  await expect.poll(() => server.saved()).toEqual([...NAMES].sort());
  await expect(page.getByText(copy.upload.addedManyArchive(3))).toBeVisible();
  // One the server had saved without its answer reaching the phone is sent again, with the same key, and is not saved twice.
  const again = server.received.slice(before);
  expect(again.map(({ name }) => name).sort()).toEqual(["four.jpg", "three.jpg", "two.jpg"]);
  const distinct = (field: "key" | "post" | "position") => new Set(server.received.map((photo) => photo[field])).size;
  expect({ key: distinct("key"), post: distinct("post"), position: distinct("position") }).toEqual({ key: 4, post: 1, position: 4 });
  expect(new Set(server.received.map(({ caption }) => caption))).toEqual(new Set([CAPTION]));

  const all = server.received.length;
  await page.close();
  await aWhile(await openApp(context));
  expect(server.received, "nothing is left to send").toHaveLength(all);
});

test("two pages open at once send each photograph once between them", async ({ memberPage, context, picture }) => {
  const server = await closeHalfway(memberPage, context, picture);
  const before = server.received.length;
  await Promise.all([openApp(context), openApp(context, MEMBER_PATHS.me)]);
  await expect.poll(() => server.saved()).toEqual([...NAMES].sort());
  await aWhile(context.pages()[0]!);
  expect(server.received.slice(before).map(({ name }) => name).sort()).toEqual(["four.jpg", "three.jpg", "two.jpg"]);
});

test("another member who signs in on the same device never sends them, and they are gone when the first is back", async ({ memberPage, context, picture }) => {
  const server = await closeHalfway(memberPage, context, picture);
  const before = server.received.length;
  await context.clearCookies();
  await signIn(context, NEXT.email);
  const theirs = await openApp(context);
  await aWhile(theirs);
  await expect(theirs.getByText(copy.status.adding(1, 3))).toHaveCount(0);
  await theirs.close();
  await context.clearCookies();
  await signIn(context, MEMBER_EMAIL);
  await aWhile(await openApp(context));
  expect(server.received).toHaveLength(before);
});

test("signing out says that some are not sent yet, lets the member wait, and removes them only when told to", async ({ memberPage: page, context, picture }) => {
  await standInForBotCheck(context);
  const server = await standInForUploads(context, { "one.jpg": "lost", "two.jpg": "lost" });
  const sheet = await openUpload(page);
  await choose(sheet, ["one.jpg", "two.jpg"], picture);
  await send(sheet);
  await expect(sheet.getByText(copy.upload.mayLeave)).toBeVisible();
  await expect.poll(() => server.received.length).toBe(2);
  await sheet.getByRole("button", { name: copy.nav.closeSheet }).click();
  await page.getByRole("navigation", { name: copy.nav.tabsLabel }).getByRole("link", { name: copy.nav.settings, exact: true }).locator("visible=true").click();

  const leaving = page.getByRole("dialog", { name: copy.leaving.title });
  await page.getByRole("button", { name: copy.signOut, exact: true }).click();
  await expect(leaving.getByText(copy.status.notSent(2))).toBeVisible();
  await leaving.getByRole("button", { name: copy.leaving.wait }).click();
  await expect(leaving).toHaveCount(0);
  await expect(page.getByText(copy.status.adding(1, 2))).toBeVisible();

  await page.getByRole("button", { name: copy.signOut, exact: true }).click();
  await leaving.getByRole("button", { name: copy.leaving.remove }).click();
  await expect(page.locator("[data-home]")).toBeVisible();
  await signIn(context, MEMBER_EMAIL);
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await aWhile(page);
  expect(server.received).toHaveLength(2);
});
