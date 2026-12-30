import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { rawPaletteClass } from "../lib/colour-guard.ts";
import { contrastRatio } from "../lib/contrast.ts";
import { parseTokens, pixels, resolveToken } from "../lib/css-tokens.ts";
import { filesUnder, isTestFile } from "../lib/source-files.ts";
import { NON_TEXT, TEXT } from "./colour-pairs.ts";

const root = join(import.meta.dirname, "..");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const utilities = readFileSync(join(root, "app/utilities.css"), "utf8");
const tokens = parseTokens(css);
const color = (role: string): string => resolveToken(tokens, `--color-${role}`);
const px = (token: string, width?: number): number => pixels(resolveToken(width === undefined ? tokens : parseTokens(css, width), token));

describe("colour roles", () => {
  it("names every role the plan lists, plus the viewer and disabled roles", () => {
    for (const role of ["action", "surface", "text", "text-muted", "border", "focus", "brass", "viewer", "disabled-surface", "progress-track", "progress-fill", "progress-failed", "heading", "accent", "error", "border-subtle"]) {
      assert.ok(`--color-${role}` in tokens, `--color-${role} is missing from globals.css`);
    }
  });

  it("keeps maroon for actions and parchment for the page", () => {
    assert.equal(color("action").toLowerCase(), "#6b1d2a");
    assert.equal(color("surface").toLowerCase(), "#fbf7f0");
  });

  it("uses a navy ink for text, a darker brass, and a near-black viewer", () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color("text").slice(i, i + 2), 16)) as [number, number, number];
    assert.ok(b > r && b > g, `text colour ${color("text")} is not navy`);
    // "About #8a6a2f": nudged just darker so brass text also clears 4.5 to 1 on the sunken cream.
    const brass = [1, 3, 5].map((i) => parseInt(color("brass").slice(i, i + 2), 16));
    [0x8a, 0x6a, 0x2f].forEach((target, i) => assert.ok(Math.abs((brass[i] ?? 0) - target) <= 8, `brass ${color("brass")}`));
    assert.ok(contrastRatio(color("viewer"), "#000000") < 1.3, "viewer background is not near-black");
  });

  // The three pairs the plan names as failing today (1.46, 2.5 and 3.2 to 1).
  it("fixes the input border that measured 1.46 to 1", () => {
    assert.ok(contrastRatio(color("border"), color("surface-raised")) >= NON_TEXT);
  });

  it("fixes the placeholder that measured 2.5 to 1", () => {
    assert.ok(contrastRatio(color("text-muted"), color("surface-raised")) >= TEXT);
  });

  it("fixes the brass text that measured 3.2 to 1", () => {
    assert.ok(contrastRatio(color("brass"), color("surface")) >= TEXT);
  });
});

describe("type scale", () => {
  const sizes = Object.keys(tokens).filter((name) => /^--text-[a-z0-9]+$/.test(name));

  it("sets body text at 17px", () => {
    assert.equal(px("--text-base"), 17);
  });

  it("has no size below 15px, so nothing is left at 14px", () => {
    assert.ok(sizes.length >= 6);
    for (const name of sizes) assert.ok(px(name) >= 15, `${name} is ${px(name)}px`);
  });

  it("grows from small to the largest heading", () => {
    const order = sizes.map(px);
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  it("removes Tailwind's own sizes, so a stray text-sm cannot come back", () => {
    assert.match(css, /--text-\*:\s*initial/);
  });

  it("gives body copy a line height of at least 1.5", () => {
    for (const name of ["--text-small", "--text-base"]) {
      assert.ok(Number(resolveToken(tokens, `${name}--line-height`)) >= 1.5, name);
    }
  });
});

describe("spacing grid", () => {
  const steps = Object.keys(tokens).filter((name) => name.startsWith("--spacing-grid-"));

  it("defines grid steps that are all whole multiples of 8px", () => {
    assert.ok(steps.length >= 6);
    for (const name of steps) assert.equal(px(name) % 8, 0, `${name} is ${px(name)}px`);
  });

  it("names each step by its multiple of 8px", () => {
    for (const name of steps) assert.equal(px(name), Number(name.replace("--spacing-grid-", "")) * 8, name);
  });
});

// The guard itself, and its tests, live in lib/colour-guard.ts: one set of rules for every file the app ships.
const RAW_PALETTE = rawPaletteClass(tokens);

const sources = (dir: string) => filesUnder(dir, (name) => name.endsWith(".tsx") && !isTestFile(name));

describe("components use the tokens", () => {
  it("has no 14px, 12px or arbitrary pixel text left in a page or component", () => {
    const offenders = sources(root).filter((path) => /\btext-(?:sm|xs|3xl|\[\d+px\])(?![\w-])/.test(readFileSync(path, "utf8")));
    assert.deepEqual(offenders.map((path) => path.slice(root.length + 1)), []);
  });

  it("styles the basic parts with role names only, never a raw palette name or hex value", () => {
    const dir = join(root, "components/ui");
    const files = readdirSync(dir).filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"));
    assert.deepEqual(files.sort(), ["arrow.tsx", "button.tsx", "card.tsx", "choice.tsx", "disclosure.tsx", "input.tsx", "label.tsx", "page-title.tsx", "remove-chip.tsx", "section-title.tsx", "select.tsx", "sheet.tsx", "switch-row.tsx", "taken-over.tsx", "textarea.tsx"]);
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      assert.doesNotMatch(source, RAW_PALETTE, file);
      assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, file);
      assert.doesNotMatch(source, /\btext-(sm|xs)\b|\btext-\[/, file);
    }
  });
});

describe("hand-written utilities", () => {
  // Tailwind makes bottom-*, p-*, size-* and the like from every --spacing-* token. A hand-written @utility with one of
  // those names would be drawn by whichever rule comes last, so the two are kept apart.
  const spacingFamilies = ["inset", "inset-x", "inset-y", "top", "right", "bottom", "left", "start", "end", "m", "mx", "my", "mt", "mr", "mb", "ml", "p", "px", "py", "pt", "pr", "pb", "pl", "w", "h", "size", "min-w", "min-h", "max-w", "max-h", "gap", "gap-x", "gap-y", "space-x", "space-y", "translate-x", "translate-y", "scroll-m", "scroll-p"];

  it("never share a name with a utility Tailwind builds from a spacing token", () => {
    const spacing = Object.keys(tokens)
      .filter((name) => name.startsWith("--spacing-"))
      .map((name) => name.slice("--spacing-".length));
    const generated = new Set(spacingFamilies.flatMap((family) => spacing.map((token) => `${family}-${token}`)));
    const names = [...(css + utilities).matchAll(/@utility\s+([\w-]+)/g)].map((match) => match[1] as string);
    assert.ok(names.includes("fab-offset") && names.includes("pb-tab-bar"), names.join(", "));
    assert.deepEqual(names.filter((name) => generated.has(name)), []);
  });
});

describe("the shared look", () => {
  // The five widths every member screen is tested at (e2e/member-projects.ts), and the last and first pixel of each step.
  const PHONES = [360, 390, 767];
  const TABLETS = [768, 820, 1023];
  const LAPTOPS = [1024, 1180, 1366];
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const filesWith = (pattern: RegExp) => sources(root).filter((path) => pattern.test(readFileSync(path, "utf8"))).map((path) => path.slice(root.length + 1)).sort();

  it("gives a finger 48px, whatever the letters' size, from one token", () => {
    assert.equal(tokens["--spacing-touch"], "48px");
    assert.match(utilities, /@utility touch-target\s*{[^}]*min-width: var\(--spacing-touch\);[^}]*min-height: var\(--spacing-touch\);/);
    assert.deepEqual(filesWith(/\bmin-[hw]-(?:9|1[0-2])\b/), [], "a size of its own in place of the token");
  });

  it("keeps the page 16px from the edge on a phone, 24px on a tablet and 32px on a laptop", () => {
    for (const width of PHONES) assert.equal(px("--spacing-gutter", width), 16, `${width}`);
    for (const width of TABLETS) assert.equal(px("--spacing-gutter", width), 24, `${width}`);
    for (const width of LAPTOPS) assert.equal(px("--spacing-gutter", width), 32, `${width}`);
  });

  it("gives the header, the page, the footer and a sheet that same margin", () => {
    for (const file of ["components/header-bar.tsx", "components/page-shell.tsx", "components/site-footer.tsx", "components/ui/sheet.tsx"]) {
      assert.match(read(file), /\bpx-gutter\b/, file);
      assert.doesNotMatch(read(file), /\bpx-(?:\d|grid)/, file);
    }
  });

  it("sets a page's title at 26px on a phone and 36px from a tablet up, always above its sections' titles", () => {
    for (const width of PHONES) assert.deepEqual([px("--text-title", width), px("--text-section", width)], [26, 22]);
    for (const width of [...TABLETS, ...LAPTOPS]) assert.deepEqual([px("--text-title", width), px("--text-section", width)], [36, 26]);
  });

  it("gives the front page alone a larger title: 30px on a phone, where its two lines still fit the narrowest, and 48px from a tablet up", () => {
    for (const width of PHONES) assert.equal(px("--text-front", width), 30);
    for (const width of [...TABLETS, ...LAPTOPS]) assert.equal(px("--text-front", width), 48);
    assert.deepEqual(filesWith(/\btext-front\b/), ["app/(home)/page.tsx"]);
  });

  it("draws every page's title and every section's with the one part for it", () => {
    assert.deepEqual(filesWith(/<h1\b/), ["components/ui/page-title.tsx"]);
    assert.deepEqual(filesWith(/\btext-title\b/), ["components/ui/page-title.tsx"]);
    assert.deepEqual(filesWith(/\btext-section\b/), ["components/ui/section-title.tsx"]);
  });

  it("keeps words to one reading width of 640px", () => {
    assert.equal(px("--container-reading"), 640);
    assert.deepEqual(filesWith(/\bmax-w-(?:lg|xl|[2-5]xl|7xl|prose)\b/).filter((file) => file !== "components/ui/sheet.tsx"), []);
  });

  it("parts areas with the one soft divider", () => {
    for (const file of ["components/header-bar.tsx", "components/site-footer.tsx", "components/bottom-tabs.tsx", "components/photo-details-sheet.tsx", "components/ui/sheet.tsx", "components/ui/card.tsx"]) {
      assert.match(read(file), /\bborder-border-subtle\b/, file);
    }
    assert.match(read("components/providers.tsx"), /"--normal-border": "var\(--color-border-subtle\)"/);
  });

  it("keeps the darker line for what a member presses, types in or drops a photograph on, and a progress bar's track", () => {
    assert.deepEqual(filesWith(/\bborder-border\b(?!-)/), [
      "components/ui/button.tsx",
      "components/ui/choice.tsx",
      "components/ui/input.tsx",
      "components/ui/switch-row.tsx",
      "components/upload-photo-row.tsx",
      "components/upload-picker.tsx",
      "components/upload-progress-bar.tsx",
    ]);
  });
});

describe("the edge-to-edge grid", () => {
  it("steps out past the page's side padding by exactly that padding, from one gutter token, on a phone only", () => {
    const shell = readFileSync(join(root, "components/page-shell.tsx"), "utf8");
    assert.ok("--spacing-gutter" in tokens, "--spacing-gutter is missing from globals.css");
    assert.match(shell, /\bpx-gutter\b/);
    assert.doesNotMatch(shell, /\bpx-\d/);
    const bleed = /@utility bleed-x\s*{([\s\S]*?)\n}/.exec(utilities)?.[1] ?? "";
    assert.match(bleed, /margin-inline:\s*calc\(-1 \* var\(--spacing-gutter\)\)/);
    assert.match(bleed, /@media \(width < 48rem\)/);
  });
});
