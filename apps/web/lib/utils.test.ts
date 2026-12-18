import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseTokens } from "./css-tokens.ts";
import { cn, TOKEN_GRID_STEPS, TOKEN_TEXT_SIZES } from "./utils.ts";

describe("cn with the design tokens", () => {
  it("keeps the small text size and a text colour together", () => {
    assert.equal(cn("text-text", "text-small"), "text-text text-small");
    assert.equal(cn("text-small", "text-on-action"), "text-small text-on-action");
  });

  it("still lets a later text size replace an earlier one", () => {
    assert.equal(cn("text-base", "text-small"), "text-small");
    assert.equal(cn("text-small", "text-2xl"), "text-2xl");
  });

  it("still lets a later text colour replace an earlier one", () => {
    assert.equal(cn("text-text", "text-text-muted"), "text-text-muted");
  });

  it("lets a later role colour replace an earlier one", () => {
    assert.equal(cn("bg-surface", "bg-action"), "bg-action");
    assert.equal(cn("border-border", "border-action"), "border-action");
    assert.equal(cn("ring-focus", "ring-action"), "ring-action");
  });

  it("lets a later grid step replace an earlier one", () => {
    assert.equal(cn("px-grid-2", "px-grid-3"), "px-grid-3");
    assert.equal(cn("gap-grid-1", "gap-grid-2"), "gap-grid-2");
  });

  it("keeps a border width and a border colour together", () => {
    assert.equal(cn("border", "border-border"), "border border-border");
  });
});

describe("cn and globals.css agree", () => {
  const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));

  it("knows every text size the type scale declares", () => {
    const sizes = Object.keys(tokens)
      .filter((name) => /^--text-[a-z0-9]+$/.test(name))
      .map((name) => name.replace("--text-", ""));
    for (const size of sizes) assert.equal(cn("text-xs", `text-${size}`), `text-${size}`, size);
    assert.deepEqual(sizes.filter((size) => !["base", "lg", "xl", "2xl", "4xl", "5xl"].includes(size)).sort(), [...TOKEN_TEXT_SIZES].sort());
  });

  it("knows every step of the spacing grid", () => {
    const steps = Object.keys(tokens)
      .filter((name) => name.startsWith("--spacing-grid-"))
      .map((name) => name.replace("--spacing-", ""));
    assert.deepEqual(steps.sort(), [...TOKEN_GRID_STEPS].sort());
  });
});
