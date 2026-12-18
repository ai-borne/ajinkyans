import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { contrastRatio } from "../lib/contrast.ts";
import { parseTokens, resolveToken } from "../lib/css-tokens.ts";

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

const TEXT = 4.5;
const NON_TEXT = 3;

// Text colour on the background it is drawn over. Raw values live in globals.css only.
const textPairs: Array<[string, string]> = [
  ["text", "surface"],
  ["text", "surface-raised"],
  ["text", "surface-sunken"],
  ["text-muted", "surface"],
  ["text-muted", "surface-raised"],
  ["text-muted", "surface-sunken"],
  ["maroon-950", "surface"],
  ["action", "surface"],
  ["action", "surface-raised"],
  ["action-hover", "surface"],
  ["on-action", "action"],
  ["on-action", "action-hover"],
  ["brass", "surface"],
  ["brass", "surface-raised"],
  ["brass", "surface-sunken"],
  ["on-viewer", "viewer"],
  ["on-viewer-muted", "viewer"],
  ["on-viewer", "viewer-raised"],
  ["on-viewer-muted", "viewer-raised"],
  ["on-viewer", "viewer-hover"],
  // A failed photograph's message, drawn on the page and on its raised card.
  ["progress-failed", "surface"],
  ["progress-failed", "surface-raised"],
];

// Borders, focus rings and the edges of controls need 3 to 1 against what they sit on.
const nonTextPairs: Array<[string, string]> = [
  ["border", "surface"],
  ["border", "surface-raised"],
  ["border", "surface-sunken"],
  ["focus", "surface"],
  ["focus", "surface-raised"],
  ["focus", "surface-sunken"],
  ["viewer-focus", "viewer"],
  ["viewer-focus", "viewer-raised"],
  ["viewer-border", "viewer"],
  ["viewer-disabled", "viewer-raised"],
  ["action", "surface"],
  ["disabled-text", "disabled-surface"],
  // The upload progress bar: its fill against its track and the page, and a failed photograph's outline.
  ["progress-fill", "progress-track"],
  ["progress-fill", "surface"],
  ["progress-failed", "surface"],
];

describe("colour roles", () => {
  it("names every role the plan lists, plus the viewer and disabled roles", () => {
    for (const role of ["action", "surface", "text", "text-muted", "border", "focus", "brass", "viewer", "disabled-surface", "progress-track", "progress-fill", "progress-failed"]) {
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

  for (const [fg, bg] of textPairs) {
    it(`text ${fg} on ${bg} reaches ${TEXT} to 1`, () => {
      const ratio = contrastRatio(color(fg), color(bg));
      assert.ok(ratio >= TEXT, `${fg} on ${bg} is ${ratio.toFixed(2)}`);
    });
  }

  for (const [fg, bg] of nonTextPairs) {
    it(`edge ${fg} on ${bg} reaches ${NON_TEXT} to 1`, () => {
      const ratio = contrastRatio(color(fg), color(bg));
      assert.ok(ratio >= NON_TEXT, `${fg} on ${bg} is ${ratio.toFixed(2)}`);
    });
  }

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

// A utility that names a raw palette colour (bg-maroon-800, text-white, ring-ink-900/40 ...).
const RAW_PALETTE = /(?:bg|text|border|ring|ring-offset|placeholder|outline|fill|stroke|divide|from|to)-(?:maroon|cream|ink|gold|night|white|black)\b/;

const SKIP = new Set(["node_modules", ".next", ".vinext", ".cloudflare", "dist", "public"]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

describe("components use the tokens", () => {
  it("has no 14px, 12px or arbitrary pixel text left in a page or component", () => {
    const offenders = sources(root).filter((path) => /\btext-(?:sm|xs|3xl|\[\d+px\])(?![\w-])/.test(readFileSync(path, "utf8")));
    assert.deepEqual(offenders.map((path) => path.slice(root.length + 1)), []);
  });

  it("styles the basic parts with role names only, never a raw palette name or hex value", () => {
    const dir = join(root, "components/ui");
    const files = readdirSync(dir).filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"));
    assert.deepEqual(files.sort(), ["button.tsx", "card.tsx", "input.tsx", "label.tsx", "textarea.tsx"]);
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      assert.doesNotMatch(source, RAW_PALETTE, file);
      assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, file);
      assert.doesNotMatch(source, /\btext-(sm|xs)\b|\btext-\[/, file);
    }
  });

  it("keeps new colour values in globals.css only", () => {
    const offenders = sources(root).filter((path) => /#[0-9a-fA-F]{6}\b|\brgba?\(/.test(readFileSync(path, "utf8")));
    assert.deepEqual(offenders.map((path) => path.slice(root.length + 1)), []);
  });
});
