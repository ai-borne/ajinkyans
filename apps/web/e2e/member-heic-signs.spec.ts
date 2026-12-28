import { copy } from "../content/copy/index.ts";
import { quarterFile } from "../lib/image-fixtures.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { addButton, chooseFrom, post, uploadSheet } from "./adding.ts";
import { accessibilityProblems } from "./axe.ts";
import { aWhile, decoderAsked, heicFile, heicNamedJpg, heicPhoto, opensHeic, tiles, timesOpened } from "./heic-files.ts";
import { expect, live, test } from "./member.ts";
import { standInForUploads } from "./upload-route.ts";

// How a HEIC looks in the upload sheet while it is being opened, at every size. What is done with it is in member-heic.spec.ts.

const jpg = () => ({ name: "four.jpg", mimeType: "image/jpeg", buffer: Buffer.from(quarterFile(120, 80, "jpeg")) });

test("each HEIC shows the plain sign and then its own picture, one after another and before Post; a JPG keeps the picture it had", async ({ memberPage: page }) => {
  await opensHeic(page.context(), false);
  const asked = decoderAsked(page);
  const server = await standInForUploads(page);
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/*.wasm", async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto(MEMBER_PATHS.me);
  await live(page);
  const heics = [heicPhoto("0.heic", heicFile("wide-colour")), heicPhoto("1.heic", heicFile("turned").subarray(0, 900)), heicNamedJpg(heicFile("turned"))];
  await chooseFrom(page, addButton(page), [...heics, jpg()]);
  const sheet = uploadSheet(page);
  await expect.poll(() => tiles(sheet)).toEqual(["sign", "sign", "sign", "wide red", "nothing"]);
  const chosen = await sheet.locator("li img").getAttribute("src");
  await expect.poll(() => asked.filter((path) => path.endsWith(".wasm")).length).toBe(1);
  await aWhile(page);
  expect(await timesOpened(page), "the others wait").toBe(1);

  arrive();
  await expect.poll(() => tiles(sheet)).toEqual(["wide red", "sign", "tall blue", "wide red", "nothing"]);
  await expect(sheet.locator("li img").last()).toHaveAttribute("src", chosen!);
  await expect.poll(() => timesOpened(page), "the JPG is not opened").toBe(3);
  await expect(sheet.getByText(copy.upload.problem(2, copy.upload.heic)), "said at Post").toHaveCount(0);
  expect(await accessibilityProblems(page)).toEqual([]);

  await sheet.getByRole("button", { name: copy.upload.removePhoto(1), exact: true }).click();
  await expect.poll(() => tiles(sheet)).toEqual(["sign", "tall blue", "wide red", "nothing"]);
  expect(server.received).toEqual([]);
  await post(sheet, 3);
  await expect.poll(() => server.saved()).toEqual(["four.jpg", "was-heic.jpg"]);
  expect(await timesOpened(page), "only the JPG is opened for Post").toBe(4);
});
