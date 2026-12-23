import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";

// The accessibility check the screen tests use (axe), run inside a real browser, where it can also measure contrast.
// Lighthouse only drives Chromium. axe-core comes with vitest-axe, so it is found from there and is not a package of its own.
const fromVitestAxe = createRequire(createRequire(import.meta.url).resolve("vitest-axe"));
const source = readFileSync(fromVitestAxe.resolve("axe-core/axe.min.js"), "utf8");

type Axe = { run: () => Promise<{ violations: { id: string; nodes: { target: unknown[]; failureSummary?: string }[] }[] }> };

// The one finding that is not reported: the member's initials in the header's avatar. They are a small picture of the member
// (hidden from screen readers), and the link they sit in is named for where it goes. Only that rule on only that link.
const INITIALS = { rule: "label-content-name-mismatch", drawing: "[data-avatar]" } as const;

/** Every other accessibility problem on the page as it stands, one line each, so a failure says what to mend. */
export async function accessibilityProblems(page: Page): Promise<string[]> {
  await page.evaluate(source);
  return page.evaluate(async ({ rule, drawing }) => {
    const { violations } = await (window as unknown as { axe: Axe }).axe.run();
    const isInitials = (id: string, target: unknown[]) => id === rule && document.querySelector(String(target[0]))?.querySelector(drawing) != null;
    return violations.flatMap(({ id, nodes }) =>
      nodes.filter((node) => !isInitials(id, node.target)).map((node) => `${id}: ${node.target.join(" ")} ${node.failureSummary ?? ""}`),
    );
  }, INITIALS);
}
