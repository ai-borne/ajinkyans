import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { filesUnder } from "@/lib/source-files";
import { axe } from "@/screen-test/axe";

// The address being opened, which the Batch outline takes its year from.
vi.mock("next/navigation", () => ({ useParams: () => ({ year: "1998" }) }));

// What a member sees between tapping a tab and the server's answer: the screen's own title, and words for a screen reader.
const SCREENS: { page: string; title: string | null; words: string; load: () => Promise<{ default: ComponentType }> }[] = [
  { page: "archive", title: copy.nav.feed, words: copy.archive.loading, load: () => import("./archive/loading") },
  { page: "batch/[year]", title: copy.batch.title(1998), words: copy.archive.loading, load: () => import("./batch/[year]/loading") },
  { page: "me", title: copy.profile.meTitle, words: copy.archive.loading, load: () => import("./me/loading") },
  { page: "settings", title: copy.nav.settings, words: copy.settings.loading, load: () => import("./settings/loading") },
  { page: "notifications", title: copy.notices.title, words: copy.notices.loading, load: () => import("./notifications/loading") },
  { page: "review", title: copy.review.title, words: copy.review.loading, load: () => import("./review/loading") },
  { page: "directory", title: copy.directory.title, words: copy.directory.loading, load: () => import("./directory/loading") },
  { page: "photo/[id]", title: null, words: copy.photo.loading, load: () => import("./photo/[id]/loading") },
];

describe("the member screens' placeholders", () => {
  for (const { page, title, words, load } of SCREENS) {
    it(`${page} keeps its title, says it is loading, and passes the accessibility check`, async () => {
      const { default: Loading } = await load();
      const { container } = render(<Loading />);
      if (title) expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(words);
      expect(container.querySelector("main[data-loading-screen]")).not.toBeNull();
      expect(await axe(container)).toHaveNoViolations();
      cleanup();
    });
  }

  // The placeholder is sent before the page is finished, so a page that turns people away must do it above the placeholder.
  it("each have a layout beside them that checks first, so the server still answers with a real redirect or not-found", () => {
    for (const { page } of SCREENS) {
      const layout = readFileSync(join(import.meta.dirname, page, "layout.tsx"), "utf8");
      expect(layout, page).toMatch(page === "batch/[year]" ? /notFound\(\)/ : /MemberGate|await (Promise\.all\(\[)?gateMember\(/);
    }
    const withPlaceholder = filesUnder(import.meta.dirname, (name) => name === "loading.tsx").map((path) => relative(import.meta.dirname, dirname(path)));
    expect(withPlaceholder.sort()).toEqual(SCREENS.map(({ page }) => page).sort());
  });

  // Whatever a page would refuse after its first line has to be refused in that layout too (gates.test.tsx runs each one).
  it("refuse in that layout everything the page itself turns away", () => {
    const refusals = (path: string) => [...readFileSync(join(import.meta.dirname, path), "utf8").matchAll(/^.*\b(notFound|redirect)\(/gm)].map((found) => found[1]!);
    for (const { page } of SCREENS) {
      // The Feed's own redirect is the member check, which its MemberGate makes.
      if (page === "archive") continue;
      expect([...new Set(refusals(`${page}/layout.tsx`))], page).toEqual([...new Set(refusals(`${page}/page.tsx`))]);
    }
  });

  // These only send the member somewhere else, or are seen once. With a placeholder the server would begin the page
  // before it knows, and the plain redirect would be lost.
  it("are not given to the addresses that only send a member on", () => {
    for (const page of ["", "enter", "upload", "onboarding", "waiting"]) {
      expect(existsSync(join(import.meta.dirname, page, "loading.tsx")), page).toBe(false);
    }
  });
});
