import type { Locator, Page, Request } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { MEMBER } from "./fake-data.ts";
import { avatar, expect, tab, tiles } from "./member.ts";

// For the tests that time how soon a tap shows something.

// How soon a tap must show something, in the browser's own clock.
export const RESPONDS_WITHIN_MS = 100;

export const TABS = [
  { label: copy.nav.me, path: MEMBER_PATHS.me, title: copy.profile.meTitle },
  { label: copy.nav.batch, path: `/batch/${MEMBER.passout_year}`, title: copy.batch.title(MEMBER.passout_year) },
  { label: copy.nav.feed, path: MEMBER_PATHS.feed, title: copy.nav.feed },
] as const;

export const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
export const bell = (page: Page) => page.getByRole("banner").locator(`a[href="${MEMBER_PATHS.notifications}"]`);

type Place = { path: string; title: string; link: (page: Page) => Locator };

/** Where a tap in the frame lights what was tapped: the three tabs, and the avatar for Settings. */
export const LIT_PLACES: readonly Place[] = [
  ...TABS.map(({ label, path, title }) => ({ path, title, link: (page: Page) => tab(page, label) })),
  { path: MEMBER_PATHS.settings, title: copy.nav.settings, link: avatar },
];

/** Everywhere the frame around a member's page leads: those and the bell. */
export const PLACES: readonly Place[] = [
  ...LIT_PLACES,
  { path: MEMBER_PATHS.notifications, title: copy.notices.title, link: bell },
];

/** A request for a screen's outline (loading.tsx), made ahead of a tap. */
export const isPrefetch = (request: Request) => request.headers()["next-router-prefetch"] !== undefined;

// Playwright's own "networkidle" is reached once for each whole page, so it does not wait for anything a tap or a refresh asks for.
const QUIET_FOR_MS = 250;

/** Counts what the browser is still waiting for, so a test can go on once it has been given everything it asked for. */
export function untilQuiet(page: Page): () => Promise<void> {
  const waiting = new Set<Request>();
  let changed = Date.now();
  page.on("request", (request) => {
    waiting.add(request);
    changed = Date.now();
  });
  for (const over of ["requestfinished", "requestfailed"] as const) {
    page.on(over as "requestfinished", (request) => {
      waiting.delete(request);
      changed = Date.now();
    });
  }
  return () => expect.poll(() => waiting.size === 0 && Date.now() - changed > QUIET_FOR_MS).toBe(true);
}

/** Milliseconds from the tap to the outline being in the page, timed inside the page so the test's own travel is not counted. */
export async function timeToPlaceholder(page: Page, link: Locator): Promise<number> {
  const answered = await timeTo(page, link, null);
  await expect(page.locator("[data-loading-screen]")).toBeVisible();
  return answered();
}

/** The same, to the page itself with its photographs and no outline: a tab that was open a moment ago is kept. */
export async function timeToKeptPage(page: Page, link: Locator, title: string): Promise<number> {
  const answered = await timeTo(page, link, title);
  await expect(heading(page, title)).toBeVisible();
  await expect(tiles(page).first()).toBeVisible();
  await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
  return answered();
}

async function timeTo(page: Page, link: Locator, title: string | null): Promise<() => Promise<number>> {
  await page.evaluate((title) => {
    const store = window as unknown as { answered: Promise<number> };
    store.answered = new Promise((resolve) => {
      document.addEventListener(
        "click",
        (event) => {
          const seen = () => (title === null ? document.querySelector("[data-loading-screen]") !== null : document.querySelector("h1")?.textContent === title);
          const watcher = new MutationObserver(() => {
            if (!seen()) return;
            watcher.disconnect();
            resolve(performance.now() - event.timeStamp);
          });
          watcher.observe(document.body, { childList: true, subtree: true });
        },
        { once: true, capture: true },
      );
    });
  }, title);
  await link.click();
  return () => page.evaluate(() => (window as unknown as { answered: Promise<number> }).answered);
}
