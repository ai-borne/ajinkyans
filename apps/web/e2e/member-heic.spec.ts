import type { Locator, Page, Request } from "@playwright/test";
import { CAPTURE_DAY_FIELD, checkPhotoCopies, type PhotoCopies } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { WORKERS_FOLDER } from "../lib/built-files.ts";
import { DIAGNOSTICS_PATH } from "../lib/diagnostics-sentry.ts";
import { quarterFile, readQuarters, topLeftColor } from "../lib/image-fixtures.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { addButton, chooseFrom, post, uploadSheet } from "./adding.ts";
import { accessibilityProblems } from "./axe.ts";
import { decoderAsked, heicFile, heicPhoto, opensHeic } from "./heic-files.ts";
import { expect, live, test } from "./member.ts";
import { standInForUploads } from "./upload-route.ts";

// A HEIC from an iPhone, chosen in a browser that cannot open one: the worker, the decoder, its policy and the canvas are the built
// app's own. The rules without a browser are in lib/heic-picture.test.ts and lib/heic-decoder-web.test.ts.

const NAME = "IMG_2031.heic";
const PLACE = /GPS|10\.5|20\.5/;

async function choose(page: Page, buffer: Buffer, name = NAME) {
  await page.goto(MEMBER_PATHS.me);
  await live(page);
  await chooseFrom(page, addButton(page), [heicPhoto(name, buffer)]);
  return uploadSheet(page);
}

/** The next photograph sent, as the server gets it. */
async function sent(asked: Promise<Request>) {
  const request = await asked;
  const type = (await request.headerValue("content-type"))!;
  const form = await new Response(new Uint8Array(request.postDataBuffer()!), { headers: { "content-type": type } }).formData();
  const file = async (field: string) => new Uint8Array(await (form.get(field) as File).arrayBuffer());
  return { day: form.get(CAPTURE_DAY_FIELD), copies: async () => ({ master: await file("master"), display: await file("display"), thumb: await file("thumb") }) as PhotoCopies<Uint8Array> };
}
const nextUpload = (page: Page) => page.waitForRequest((request) => new URL(request.url()).pathname === "/api/v1/uploads");

for (const [photo, size, quarters, topLeft] of [
  ["turned", { width: 64, height: 128 }, ["blue", "red", "yellow", "green"], [26, 26, 204]],
  // The file says 204, 26, 26 in an iPhone's wider colours. That is this red in ordinary ones, and left as it was it would look pale.
  ["wide-colour", { width: 1200, height: 800 }, ["red", "green", "blue", "yellow"], [223, 0, 0]],
] as const) {
  test(`a HEIC (${photo}) is added with its date, the right way up and without its place, where the browser cannot open one`, async ({ memberPage: page, browserName }) => {
    await opensHeic(page.context(), false);
    const asked = decoderAsked(page);
    await standInForUploads(page);
    const sheet = await choose(page, heicFile(photo));
    expect(asked, "nothing is fetched before the photograph is made ready").toEqual([]);
    const upload = nextUpload(page);
    await post(sheet, 1);
    const { day, copies } = await sent(upload);
    expect(day).toBe("2019-03-09");
    await expect(page.getByText(copy.upload.addedArchive).first()).toBeVisible();
    expect(asked.map((path) => path.split(".").pop()).sort()).toEqual(["js", "wasm"]);
    // WebKit does not show a test the pictures that a page sends.
    if (browserName === "webkit") return;
    const pictures = await copies();
    expect(checkPhotoCopies(pictures)).toMatchObject({ ok: true, ...size });
    for (const [index, part] of topLeftColor(pictures.display).entries()) expect(Math.abs(part - topLeft[index]!)).toBeLessThanOrEqual(6);
    for (const bytes of Object.values(pictures)) {
      expect(readQuarters(bytes).quarters).toEqual(quarters);
      expect(Buffer.from(bytes).toString("latin1")).not.toMatch(/Exif|2019:03:09/);
      expect(Buffer.from(bytes).toString("latin1")).not.toMatch(PLACE);
    }
  });
}

test("a browser that opens a HEIC itself, as Safari does, never fetches the decoder", async ({ memberPage: page }) => {
  await opensHeic(page.context(), true);
  const asked = decoderAsked(page);
  await standInForUploads(page);
  const sheet = await choose(page, heicFile("turned"));
  const upload = nextUpload(page);
  await post(sheet, 1);
  expect((await sent(upload)).day).toBe("2019-03-09");
  await expect(page.getByText(copy.upload.addedArchive).first()).toBeVisible();
  expect(asked).toEqual([]);
});

/** What each tile of the upload list shows: the plain sign, or its picture's shape and the colour of its top left corner. */
const tiles = (sheet: Locator) =>
  sheet.locator("ul.photo-row > li").evaluateAll((all) =>
    all.map((tile) => {
      const picture = tile.querySelector("img");
      if (!picture) return tile.querySelector("[data-no-preview]") ? "sign" : "nothing";
      if (!picture.naturalWidth) return "not drawn yet";
      const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
      context.drawImage(picture, 0, 0, picture.naturalWidth / 4, picture.naturalHeight / 4, 0, 0, 1, 1);
      const [red, , blue] = context.getImageData(0, 0, 1, 1).data;
      return `${picture.naturalWidth > picture.naturalHeight ? "wide" : "tall"} ${red! > blue! ? "red" : "blue"}`;
    }),
  );

test("each HEIC shows the plain sign, and its own picture once it is made ready; a JPG keeps the picture it had", async ({ memberPage: page }) => {
  await opensHeic(page.context(), false);
  const asked = decoderAsked(page);
  // The server never answers, so every photograph stays in the list to be looked at.
  await page.route("**/api/v1/uploads", () => undefined);
  await page.goto(MEMBER_PATHS.me);
  await live(page);
  const jpg = { name: "four.jpg", mimeType: "image/jpeg", buffer: Buffer.from(quarterFile(120, 80, "jpeg")) };
  const heics = [heicFile("wide-colour"), heicFile("turned").subarray(0, 900), heicFile("turned")];
  await chooseFrom(page, addButton(page), [...heics.map((buffer, index) => heicPhoto(`${index}.heic`, buffer)), jpg]);
  const sheet = uploadSheet(page);
  await expect.poll(() => tiles(sheet)).toEqual(["sign", "sign", "sign", "wide red", "nothing"]);
  const chosen = await sheet.locator("li img").getAttribute("src");
  expect(asked, "nothing is fetched before Post").toEqual([]);

  await post(sheet, 4);
  await addButton(page).click();
  await expect.poll(() => tiles(sheet)).toEqual(["wide red", "sign", "tall blue", "wide red"]);
  await expect(sheet.locator("li img").last()).toHaveAttribute("src", chosen!);
  await expect(sheet.getByText(copy.upload.problem(2, copy.upload.heic))).toBeVisible();
  expect(await accessibilityProblems(page)).toEqual([]);
});

test("a broken HEIC gets its explanation and no Retry, and the report says nothing of the photograph", async ({ memberPage: page }) => {
  await opensHeic(page.context(), false);
  const report = page.waitForRequest((request) => new URL(request.url()).pathname === DIAGNOSTICS_PATH);
  const sheet = await choose(page, heicFile("turned").subarray(0, 900));
  await post(sheet, 1);
  await page.getByRole("button", { name: copy.status.show, exact: true }).click();
  await expect(sheet.getByText(copy.upload.problem(1, copy.upload.heic))).toBeVisible();
  await expect(sheet.locator("li [data-no-preview]")).toBeVisible();
  await expect(sheet.getByRole("button", { name: copy.upload.submit(0), exact: true })).toBeDisabled();
  const said = (await report).postData() ?? "";
  expect(said).toContain('"code":"heic_unreadable"');
  expect(said).not.toMatch(/IMG_2031|2019|Exif|latitude/i);
});

test("the decoder comes from this site with a policy of its own, and no page may run WebAssembly", async ({ memberPage: page, request }) => {
  await opensHeic(page.context(), false);
  const asked = decoderAsked(page);
  await standInForUploads(page);
  const upload = nextUpload(page);
  await post(await choose(page, heicFile("turned")), 1);
  await upload;
  for (const path of asked) {
    expect(path).toMatch(new RegExp(`^/${WORKERS_FOLDER}/[^/]+$`));
    const answer = await request.get(path);
    expect(answer.status(), path).toBe(200);
    expect(answer.headers()["content-security-policy"], path).toBe("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'");
    expect(answer.headers()["cache-control"], path).toContain("immutable");
    expect(answer.headers()["x-content-type-options"], path).toBe("nosniff");
  }
  const missing = await request.get(`/${WORKERS_FOLDER}/not-there-yet.js`);
  expect([missing.status(), missing.headers()["cache-control"]?.includes("no-store")]).toEqual([404, true]);
  expect((await request.get(MEMBER_PATHS.me)).headers()["content-security-policy"]).not.toContain("wasm");
});
