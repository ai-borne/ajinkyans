import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { expect, live, loseTheLine, test } from "./member.ts";

// What a member is told when the phone has no line, and where on the screen.

test("the band under the header says that the phone is offline, and goes when it is back", async ({ memberPage: page, context }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  const band = page.getByText(copy.status.offline, { exact: true });
  await expect(band).toHaveCount(0);
  await loseTheLine(page);
  await expect(band).toBeVisible();
  const [header, line] = [await page.locator("header").first().boundingBox(), await band.boundingBox()];
  expect(line!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await context.setOffline(false);
  await expect(band).toHaveCount(0);
});
