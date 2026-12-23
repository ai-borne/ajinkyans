import type { Page } from "@playwright/test";

// For the tests that nothing on a screen moves while it opens.

export const PICTURES = "**/photos/*/image/*";
export const FONTS = "**/fonts/*";

/** Holds every answer from these addresses back until it is let go. */
export async function hold(page: Page, address: string): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(address, async (route) => {
    await held;
    await route.fallback();
  });
  return release;
}

/**
 * Chooses the letters the page shows until the app's own font is here, and draws the app's own a little wider than they are:
 * some computers do, and a row with only a few pixels to spare would then break in two.
 */
export async function standInLetters(page: Page, family: string): Promise<void> {
  await page.route("**/*.css", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll(/Segoe UI/g, family).replace(/font-display:\s*swap/, "font-display:swap;size-adjust:104%") });
  });
}

/** The first photograph's square in a grid, or the soft shape in its place. */
export const FIRST_SQUARE = "[data-skeleton-tile], button[data-photo-id]";

/** Where the title and the first photograph (or the soft shape in its place) stood in every frame since the page, or the tap, began. */
export async function watchPlaces(page: Page, photograph = FIRST_SQUARE) {
  await page.addInitScript((photograph) => {
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    const top = (element: Element | null) => (element ? Math.round((element.getBoundingClientRect().top + window.scrollY) * 10) / 10 : null);
    const look = () => {
      const square = top(document.querySelector(photograph));
      if (square !== null) {
        const now = `title ${top(document.querySelector("h1"))}, squares ${square}, ${document.querySelector("nav[aria-label]") ? "tabs" : "no tabs"}`;
        if (seen.at(-1) !== now) seen.push(now);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, photograph);
  return {
    seen: () => page.evaluate(() => (window as unknown as { seen: string[] }).seen),
    startAgain: () => page.evaluate(() => void ((window as unknown as { seen: string[] }).seen.length = 0)),
  };
}
