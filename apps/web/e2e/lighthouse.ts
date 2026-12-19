import { createServer } from "node:net";
import { chromium } from "@playwright/test";
import lighthouse from "lighthouse";

const SCORE_SCALE = 100;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("no port"))));
    });
  });
}

// Lighthouse's accessibility score (0 to 100) for a page, measured in Playwright's own Chromium.
export async function accessibilityScore(url: string): Promise<number> {
  const port = await freePort();
  const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
  try {
    const result = await lighthouse(url, { port, output: "json", logLevel: "error", onlyCategories: ["accessibility"] });
    const score = result?.lhr.categories.accessibility?.score;
    if (typeof score !== "number") throw new Error(`Lighthouse gave no accessibility score for ${url}`);
    return Math.round(score * SCORE_SCALE);
  } finally {
    await browser.close();
  }
}
