import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { TOGETHER_EMAIL, UNLUCKY_EMAIL, WAITING_EMAIL } from "./fake-accounts.ts";
import { BATCH_COUNT, FEED_PHOTOS, MEMBER } from "./fake-data.ts";
import { expect, feedReads, firstPageShown, live, test, tiles } from "./member.ts";

// The Feed and a Batch page in the real build, opened by their address: the photographs are in the server's own answer, so
// they are on the page before any script has run, and only for a member who may see them.

const BATCH = `/batch/${MEMBER.passout_year}`;
const SCREENS = [
  { path: MEMBER_PATHS.feed, title: copy.nav.feed, count: PHOTO_PAGE_SIZE, batch: undefined },
  { path: BATCH, title: copy.batch.title(MEMBER.passout_year), count: BATCH_COUNT, batch: MEMBER.passout_year },
] as const;

test.describe("with scripts off", () => {
  test.use({ javaScriptEnabled: false });

  for (const { path, title, count } of SCREENS) {
    test(`${path} still holds its photographs, in the grid and in sight`, async ({ memberPage: page }) => {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(tiles(page)).toHaveCount(count);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText([title]);
      await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
      for (const tile of [tiles(page).first(), tiles(page).last()]) {
        await expect(tile).toBeVisible();
        await expect(tile.getByRole("img")).toHaveCSS("opacity", "1");
      }
    });
  }
});

for (const { path, title, batch } of SCREENS) {
  test(`${path} asks the database for its photographs once, on the server, beside the member's own facts`, async ({ memberPage: page }) => {
    const reads = feedReads(page);
    const troubles: string[] = [];
    page.on("pageerror", (error) => troubles.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("ERR_FAILED")) troubles.push(message.text());
    });
    const response = (await page.goto(path))!;
    const timing = (await response.headerValue("server-timing")) ?? "";
    expect(timing.match(/rpc-feed_posts;/g)).toHaveLength(1);
    expect(timing.match(/rpc-viewer_context;/g)).toHaveLength(1);
    expect(timing).not.toMatch(/x\d/);
    expect(await response.headerValue("cache-control")).toContain("no-store");
    await live(page);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveTitle(new RegExp(title));
    await firstPageShown(page, batch);
    expect(reads).toEqual([]);
    // React says so when what it draws is not what the server sent.
    expect(troubles).toEqual([]);
  });
}

test.describe("a member whose facts and photographs are given out only together", () => {
  test.use({ signedInAs: TOGETHER_EMAIL });

  for (const { path, batch } of SCREENS) {
    test(`gets ${path} with its photographs, because the server asks for both at the same time`, async ({ memberPage: page }) => {
      const reads = feedReads(page);
      expect((await page.goto(path))?.status()).toBe(200);
      await firstPageShown(page, batch);
      expect(reads).toEqual([]);
    });
  }

  test("gets a photograph's own page the same way", async ({ memberPage: page }) => {
    expect((await page.goto(`/photo/${FEED_PHOTOS[1]!.id}`))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: copy.photo.details })).toBeVisible();
  });
});

test.describe("a first read that fails", () => {
  test.use({ signedInAs: UNLUCKY_EMAIL });

  test("leaves the photographs to the browser, as before", async ({ memberPage: page }) => {
    const reads = feedReads(page);
    const response = (await page.goto(MEMBER_PATHS.feed))!;
    expect(response.status()).toBe(200);
    expect(await response.headerValue("server-timing")).toContain("rpc-feed_posts");
    await firstPageShown(page);
    expect(reads).toHaveLength(1);
  });
});

test.describe("a member who may not see photographs yet", () => {
  test.use({ signedInAs: WAITING_EMAIL });

  test("gets no photograph in any answer, though the made-up database would hand them over", async ({ memberPage: page }) => {
    const reads = feedReads(page);
    for (const path of [MEMBER_PATHS.feed, BATCH]) {
      const straight = await page.request.get(path, { maxRedirects: 0, headers: { "sec-fetch-dest": "document" } });
      const bodies = [await straight.text(), await (await page.goto(path))!.text()];
      for (const body of bodies) {
        for (const { id, uploader_id: uploader } of FEED_PHOTOS) {
          expect(body, path).not.toContain(id);
          expect(body, path).not.toContain(uploader);
        }
      }
      await expect(tiles(page)).toHaveCount(0);
    }
    expect(reads).toEqual([]);
  });
});

test("a signed-out visitor to a batch's address costs the database no photographs", async ({ request }) => {
  const response = await request.get(BATCH, { headers: { "sec-fetch-dest": "document" } });
  expect(response.status()).toBe(200);
  expect(response.headers()["server-timing"]).not.toContain("rpc-feed_posts");
  expect(await response.text()).toContain(copy.batch.signIn);
});

test("a signed-out visitor to a photograph's address is sent to sign in, and nothing is looked up for them", async ({ request }) => {
  const response = await request.get(`/photo/${FEED_PHOTOS[1]!.id}`, { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()["server-timing"]).toContain("total");
  expect(response.headers()["server-timing"]).not.toContain("rpc-feed_posts");
});
