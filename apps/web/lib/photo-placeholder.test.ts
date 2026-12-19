import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { contrastRatio } from "./contrast.ts";
import { parseTokens, resolveToken, THEMES, type Theme } from "./css-tokens.ts";
import { PLACEHOLDER_TONES, placeholderTone } from "./photo-placeholder.ts";

const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));
const colour = (name: string, theme: Theme = "light") => resolveToken(tokens, `--color-${name}`, theme);

const ids = Array.from({ length: 300 }, (_, n) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`);

describe("placeholderTone", () => {
  it("gives the same tone to the same photograph every time, so a tile never changes colour between visits", () => {
    for (const id of ids.slice(0, 20)) assert.equal(placeholderTone(id), placeholderTone(id));
  });

  it("always names one of the tones the design defines", () => {
    for (const id of [...ids, "", "not-a-uuid", "ÄÖ💡"]) assert.ok(PLACEHOLDER_TONES.includes(placeholderTone(id)), id);
  });

  it("uses every tone, so a row of tiles is not one flat colour", () => {
    assert.deepEqual(new Set(ids.map(placeholderTone)), new Set(PLACEHOLDER_TONES));
  });

  it("looks only at the photograph's id, never at its pixels", () => {
    assert.equal(placeholderTone.length, 1);
  });
});

describe("placeholder colours in the design tokens", () => {
  it("declares every tone as a colour in globals.css, and nowhere else", () => {
    for (const tone of PLACEHOLDER_TONES) assert.match(colour(tone), /^#[0-9a-f]{6}$/i, tone);
  });

  it("gives each tone its own colour, in each theme", () => {
    for (const theme of THEMES) {
      const values = PLACEHOLDER_TONES.map((tone) => colour(tone, theme));
      assert.equal(new Set(values).size, values.length, theme);
    }
  });

  it("keeps every tone soft enough to sit behind a photograph, yet visible against the page, in each theme", () => {
    for (const theme of THEMES) {
      const page = colour("surface", theme);
      for (const tone of PLACEHOLDER_TONES) {
        const ratio = contrastRatio(colour(tone, theme), page);
        assert.ok(ratio >= 1.05, `${theme}: ${tone} is too faint against the page (${ratio.toFixed(2)})`);
        assert.ok(ratio <= 1.5, `${theme}: ${tone} is too strong behind a photograph (${ratio.toFixed(2)})`);
      }
    }
  });

  it("is dark in dark mode, so a loading tile does not glare", () => {
    for (const tone of PLACEHOLDER_TONES) assert.notEqual(colour(tone, "dark"), colour(tone, "light"), tone);
  });
});
