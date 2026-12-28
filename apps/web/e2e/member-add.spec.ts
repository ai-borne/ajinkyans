import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_LAYOUTS } from "../lib/photo-layout.ts";
import { PHOTO_LAYOUT_COOKIE } from "../lib/photo-layout-cookie.ts";
import { addButton, chooseFrom, openAndAdd, post, uploadSheet } from "./adding.ts";
import { FEED_PHOTOS, MEMBER } from "./fake-data.ts";
import { avatar, expect, live, readOn, tab, test, tiles } from "./member.ts";
import { hold } from "./still.ts";
import { standInForUploads } from "./upload-route.ts";

// One Add button for every tab, which opens the one upload over whatever the member is looking at, and lets them go on looking.

const BATCH = MEMBER.passout_year;
const OTHER_BATCH = FEED_PHOTOS.find(({ batch_year }) => batch_year !== null && batch_year !== BATCH)!.batch_year!;

for (const [where, path, batch] of [
  ["the Feed", MEMBER_PATHS.feed, BATCH],
  ["another batch", `/batch/${OTHER_BATCH}`, OTHER_BATCH],
  ["Me", MEMBER_PATHS.me, BATCH],
] as const) {
  test(`the Add button on ${where} leads to the photographs, then to the sheet in place with the right batch`, async ({ memberPage: page, picture }) => {
    await page.goto(path);
    await live(page);
    const chooser = page.waitForEvent("filechooser");
    await addButton(page).click();
    expect((await chooser).isMultiple()).toBe(true);
    await expect(uploadSheet(page)).toHaveCount(0);
    await (await chooser).setFiles({ name: "one.jpg", mimeType: "image/jpeg", buffer: picture });
    await expect(uploadSheet(page).getByText(copy.upload.batchLine(String(batch)), { exact: true })).toBeVisible();
    await expect(uploadSheet(page).getByRole("button", { name: copy.upload.submit(1), exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.goBack();
    await expect(uploadSheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
}

test("the sheet begins with the photographs in one row and the caption, and all of it is in sight", async ({ memberPage: page, picture }) => {
  const sheet = await openAndAdd(page, ["one.jpg", "two.jpg", "three.jpg"], picture);
  await expect(sheet.getByRole("listitem")).toHaveCount(4);
  // Their places in the layout, not on the screen: the sheet may still be sliding up, and moves between one reading and the next.
  const tops = await sheet.locator("li").evaluateAll((all) => all.map((one) => (one as HTMLElement).offsetTop));
  expect(new Set(tops).size).toBe(1);
  await expect(sheet.getByText(/\.jpg/)).toHaveCount(0);
  await expect(sheet.getByRole("textbox")).toHaveCount(1);
  await expect(sheet.getByRole("textbox", { name: copy.upload.note })).toBeInViewport({ ratio: 1 });
  await chooseFrom(page, sheet.getByRole("button", { name: copy.upload.pickMore }), [{ name: "four.jpg", mimeType: "image/jpeg", buffer: picture }]);
  await expect(sheet.getByRole("button", { name: copy.upload.submit(4), exact: true })).toBeVisible();
});

for (const layout of PHOTO_LAYOUTS) {
  for (const [where, path] of [["the Feed", MEMBER_PATHS.feed], ["a batch", `/batch/${BATCH}`], ["Me", MEMBER_PATHS.me]] as const) {
    test(`the last photograph on ${where} and its buttons come clear of the Add button, in ${layout} layout, and that of the tabs`, async ({ memberPage: page, baseURL }) => {
      await page.context().addCookies([{ name: PHOTO_LAYOUT_COOKIE, value: layout, url: baseURL! }]);
      await page.goto(path);
      await live(page);
      if (path === MEMBER_PATHS.feed) await readOn(page, FEED_PHOTOS.length);
      const last = page.getByRole("listitem").filter({ has: tiles(page) }).last();
      await expect(last).toBeAttached();
      await expect
        .poll(async () => {
          await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
          const [add, end] = [(await addButton(page).boundingBox())!, (await last.boundingBox())!];
          return end.y + end.height <= add.y;
        })
        .toBe(true);
      const [add, me] = [(await addButton(page).boundingBox())!, (await tab(page, copy.nav.me).boundingBox())!];
      expect(add.y + add.height <= me.y || me.y + me.height <= add.y, "clear of the tabs").toBe(true);
    });
  }
}

test("Post closes the sheet, and the send goes on while the member looks at other tabs, with the band saying how far it is", async ({ memberPage: page, picture }) => {
  const server = await standInForUploads(page);
  const answer = await hold(page, "**/api/v1/uploads");
  await post(await openAndAdd(page, ["one.jpg", "two.jpg", "three.jpg"], picture), 3);
  await expect(page.getByText(copy.status.adding(1, 3))).toBeVisible();
  for (const place of [tab(page, copy.nav.me), avatar(page), tab(page, copy.nav.feed)]) {
    await place.click();
    await expect(place).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(copy.status.adding(1, 3))).toBeVisible();
  }
  expect(server.received).toEqual([]);
  answer();
  await expect.poll(() => server.saved()).toEqual(["one.jpg", "three.jpg", "two.jpg"]);
  expect(server.received).toHaveLength(3);
  expect(new Set(server.received.map((photo) => photo.post)).size, "one post").toBe(1);
  await expect(page.getByText(copy.upload.addedMany(3), { exact: true })).toBeVisible();
  await expect(page.getByText(copy.status.adding(1, 3))).toHaveCount(0);
});

test("the message at the end has room for a finger on View and Tell your batch, and View leads to the photographs", async ({ memberPage: page, picture }) => {
  await standInForUploads(page);
  await post(await openAndAdd(page, ["one.jpg", "two.jpg"], picture, MEMBER_PATHS.me), 2);
  const message = page.getByRole("listitem").filter({ hasText: copy.upload.addedMany(2) });
  for (const name of [copy.upload.view, copy.share.button]) {
    const box = (await message.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(48);
  }
  await message.getByRole("button", { name: copy.upload.view, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${MEMBER_PATHS.feed}$`));
  await expect(message).toHaveCount(0);
});
