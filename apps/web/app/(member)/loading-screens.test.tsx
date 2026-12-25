import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { filesUnder } from "@/lib/source-files";
import { axe } from "@/screen-test/axe";

// What a member sees between tapping a tab and the server's answer: the screen's own title, and words for a screen reader.
const SCREENS: { page: string; title: string | null; within?: "div"; gate?: string; words: string; load: () => Promise<{ default: ComponentType }> }[] = [
  { page: "archive", title: copy.nav.feed, words: copy.archive.loading, load: () => import("./archive/loading") },
  { page: "batch/[year]", title: copy.nav.batch, words: copy.archive.loading, load: () => import("./batch/[year]/loading") },
  { page: "me", title: copy.profile.meTitle, words: copy.archive.loading, load: () => import("./me/loading") },
  // Their titles, and the one <main>, are in the layouts beside them (settings/settings.test.tsx), so the list can stay as the pages change.
  { page: "settings/(list)", gate: "settings", title: null, within: "div", words: copy.settings.loading, load: () => import("./settings/(list)/loading") },
  { page: "settings/[section]", title: null, within: "div", words: copy.settings.loading, load: () => import("./settings/[section]/loading") },
  { page: "notifications", title: copy.notices.title, words: copy.notices.loading, load: () => import("./notifications/loading") },
  { page: "review", title: copy.review.title, words: copy.review.loading, load: () => import("./review/loading") },
  { page: "directory", title: copy.directory.title, words: copy.directory.loading, load: () => import("./directory/loading") },
  { page: "photo/[id]", title: null, words: copy.photo.loading, load: () => import("./photo/[id]/loading") },
];

describe("the member screens' placeholders", () => {
  for (const { page, title, within = "main", words, load } of SCREENS) {
    it(`${page} keeps any title of its own, says it is loading, and passes the accessibility check`, async () => {
      const { default: Loading } = await load();
      const { container } = render(<Loading />);
      if (title) expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(words);
      expect(container.querySelector(`${within}[data-loading-screen]`)).not.toBeNull();
      expect(await axe(container)).toHaveNoViolations();
      cleanup();
    });
  }

  it("start the photographs right under the top bar, where they will stay: the title is only heard", async () => {
    for (const { page, load } of SCREENS.filter(({ page }) => ["archive", "batch/[year]", "me"].includes(page))) {
      const { default: Loading } = await load();
      const { container } = render(<Loading />);
      expect(screen.getByRole("heading", { level: 1 }), page).toHaveClass("sr-only");
      expect(screen.getByRole("heading", { level: 1 }), page).toHaveAttribute("data-photo-page");
      expect(container.querySelectorAll("button, input, a"), page).toHaveLength(0);
      cleanup();
    }
  });

  // The placeholder is sent before the page is finished, so a page that turns people away must do it above the placeholder.
  it("each have a layout beside them that checks first, so the server still answers with a real redirect or not-found", () => {
    for (const { page, gate = page } of SCREENS) {
      const layout = readFileSync(join(import.meta.dirname, gate, "layout.tsx"), "utf8");
      expect(layout, page).toMatch(page === "batch/[year]" ? /notFound\(\)/ : /MemberGate|await (Promise\.all\(\[)?gateMember\(/);
    }
    const withPlaceholder = filesUnder(import.meta.dirname, (name) => name === "loading.tsx").map((path) => relative(import.meta.dirname, dirname(path)));
    expect(withPlaceholder.sort()).toEqual(SCREENS.map(({ page }) => page).sort());
  });

  // Whatever a page would refuse after its first line has to be refused in that layout too (gates.test.tsx runs each one).
  it("refuse in that layout everything the page itself turns away", () => {
    const refusals = (path: string) => [...readFileSync(join(import.meta.dirname, path), "utf8").matchAll(/^.*\b(notFound|redirect)\(/gm)].map((found) => found[1]!);
    for (const { page, gate = page } of SCREENS) {
      // The Feed's own redirect is the member check, which its MemberGate makes.
      if (page === "archive") continue;
      expect([...new Set(refusals(`${gate}/layout.tsx`))], page).toEqual([...new Set(refusals(`${page}/page.tsx`))]);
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
