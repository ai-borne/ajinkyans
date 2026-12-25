import { expect, test as base, type BrowserContext } from "@playwright/test";
import { stuckPages } from "./page-scrolls.ts";

// Every browser test starts from here, so a screen that does something the content policy does not allow fails its own test.
// The browser reports what the policy stops, or would stop while it is only watched (lib/content-policy.ts holds the setting).
// So does a test that leaves a page a member could not scroll (page-scrolls.ts).

const REPORT = "policyReport";
type ReportWindow = Record<string, (report: string) => Promise<void>>;

/** Collects what the policy stops on each page of a browser, from its very first script on. */
export async function watchPolicy(context: BrowserContext): Promise<string[]> {
  const reports: string[] = [];
  await context.exposeBinding(REPORT, (_source, report: string) => void reports.push(report));
  await context.addInitScript((name) => {
    // The bot check's own frame has a policy of its own, which is not ours to watch.
    if (window.top !== window) return;
    document.addEventListener("securitypolicyviolation", (event) => {
      const { effectiveDirective, blockedURI, sourceFile, lineNumber, sample } = event;
      const report = `${location.pathname}: ${effectiveDirective} ${blockedURI} ${sourceFile}:${lineNumber} ${sample}`;
      void (window as unknown as ReportWindow)[name]!(report);
    });
  }, REPORT);
  return reports;
}

export const test = base.extend<{ policyWatched: void; pageScrolls: void }>({
  policyWatched: [
    async ({ context }, provide) => {
      const reports = await watchPolicy(context);
      await provide();
      // One round trip to each page still open, so a report on its way has arrived.
      await Promise.all(context.pages().map((page) => page.evaluate(() => document.readyState).catch(() => null)));
      expect(reports, "things the content policy stops").toEqual([]);
    },
    { auto: true },
  ],
  pageScrolls: [
    async ({ context }, provide) => {
      await provide();
      await expect.poll(() => stuckPages(context), "pages left held still with nothing open over them").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
