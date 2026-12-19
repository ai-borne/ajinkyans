import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { rawPaletteClass } from "../lib/colour-guard.ts";
import { contrastRatio } from "../lib/contrast.ts";
import { parseTokens, resolveToken } from "../lib/css-tokens.ts";
import { filesUnder, isTestFile } from "../lib/source-files.ts";
import { NON_TEXT, TEXT } from "./colour-pairs.ts";

const root = join(import.meta.dirname, "..");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const tokens = parseTokens(css);
const color = (role: string): string => resolveToken(tokens, `--color-${role}`);
const px = (token: string): number => {
  const value = resolveToken(tokens, token);
  const match = /^([\d.]+)(rem|px)$/.exec(value);
  assert.ok(match, `${token} is "${value}", expected rem or px`);
  return Number(match[1]) * (match[2] === "rem" ? 16 : 1);
};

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
    assert.deepEqual(files.sort(), ["button.tsx", "card.tsx", "input.tsx", "label.tsx", "sheet.tsx", "textarea.tsx"]);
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
    const utilities = [...css.matchAll(/@utility\s+([\w-]+)/g)].map((match) => match[1] as string);
    assert.ok(utilities.includes("fab-offset") && utilities.includes("pb-tab-bar"), utilities.join(", "));
    assert.deepEqual(utilities.filter((name) => generated.has(name)), []);
  });
});

describe("the edge-to-edge grid", () => {
  it("steps out past the page's side padding by exactly that padding, from one gutter token, on a phone only", () => {
    const shell = readFileSync(join(root, "components/page-shell.tsx"), "utf8");
    assert.ok("--spacing-gutter" in tokens, "--spacing-gutter is missing from globals.css");
    assert.match(shell, /\bpx-gutter\b/);
    assert.doesNotMatch(shell, /\bpx-\d/);
    const bleed = /@utility bleed-x\s*{([\s\S]*?)\n}/.exec(css)?.[1] ?? "";
    assert.match(bleed, /margin-inline:\s*calc\(-1 \* var\(--spacing-gutter\)\)/);
    assert.match(bleed, /@media \(width < 48rem\)/);
  });
});
