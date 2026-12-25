import type { BrowserContext, Page } from "@playwright/test";

// A sheet and the photo viewer hold the page behind them still (lib/page-hold.ts). A hold left behind once they have gone leaves a
// member on a page that will not scroll, on every tab until the app is closed, and nothing on the screen shows it.

/** Whether the page is held still with nothing open over it. A page between two addresses cannot say yet, so it is asked again. */
async function stuck(page: Page): Promise<string | null> {
  const held = await page
    .evaluate(() => {
      const still = [document.documentElement, document.body].some((element) => getComputedStyle(element).overflowY === "hidden");
      return still && !document.querySelector("[role=dialog], dialog[open]") ? "will not scroll" : null;
    })
    .catch(() => (page.isClosed() ? null : "gave no answer"));
  return held && `${page.url()} ${held}`;
}

/** The pages still open in a browser that a member could not scroll, though nothing is open over them. */
export async function stuckPages(context: BrowserContext): Promise<string[]> {
  return (await Promise.all(context.pages().map(stuck))).filter((page) => page !== null);
}
