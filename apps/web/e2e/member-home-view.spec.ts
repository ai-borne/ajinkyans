import { copy } from "../content/copy/index.ts";
import { JOINED } from "./fake-data.ts";
import { FIRST_VIEWS, signInIsInFirstView } from "./first-view.ts";
import { expect, test } from "./member.ts";

// What a visitor sees of home before scrolling, in the real build.

test("home shows both sign-in buttons whole, and the same size, without scrolling, with the count above it", async ({ memberPage: page, context }) => {
  await context.clearCookies();
  for (const view of FIRST_VIEWS) {
    // Trial: every check of a real press, without pressing. This server has the sign-in keys, so the buttons are live.
    for (const button of await signInIsInFirstView(page, view)) await button.click({ trial: true });
    await expect(page.locator("[data-landing-counts]")).toHaveText(copy.home.counts(JOINED.alumni, JOINED.batches));
  }
});
