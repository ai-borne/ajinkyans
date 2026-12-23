import { expect, test as base, type BrowserContext } from "@playwright/test";

// Every browser test starts from here, so a screen that does something the content policy does not allow fails its own test.
// The policy is only watched for now (lib/content-policy.ts): the browser reports what it would have stopped, and stops nothing.

const REPORT = "policyReport";
type ReportWindow = Record<string, (report: string) => Promise<void>>;

/** Collects what the policy would have stopped on each page of a browser, from its very first script on. */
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

export const test = base.extend<{ policyWatched: void }>({
  policyWatched: [
    async ({ context }, provide) => {
      const reports = await watchPolicy(context);
      await provide();
      // One round trip to each page still open, so a report on its way has arrived.
      await Promise.all(context.pages().map((page) => page.evaluate(() => document.readyState).catch(() => null)));
      expect(reports, "things the content policy would have stopped").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
