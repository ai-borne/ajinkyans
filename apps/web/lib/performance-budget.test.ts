import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BUDGET_KEYS, loadBudget, parseBudget } from "./performance-budget.ts";

const root = join(import.meta.dirname, "..");
const source = (path: string) => readFileSync(join(root, path), "utf8");

describe("the performance budget file", () => {
  it("loads from performance-budget.json at the top of the web app", () => {
    const text = source("performance-budget.json");
    assert.deepEqual(loadBudget(), parseBudget(text));
  });

  it("holds the limits for landing script size, landing image size, tile image size and font size, and nothing else", () => {
    const keys = Object.keys(JSON.parse(source("performance-budget.json")) as object).sort();
    assert.deepEqual(keys, [...BUDGET_KEYS].sort());
    for (const key of ["landingScriptBytes", "landingImageBytes", "tileImageBytes", "fontBytes", "minAccessibilityScore"]) {
      assert.ok(BUDGET_KEYS.includes(key as (typeof BUDGET_KEYS)[number]), key);
    }
  });

  it("makes every limit a positive whole number", () => {
    for (const [key, value] of Object.entries(loadBudget())) {
      assert.ok(Number.isInteger(value) && value > 0, `${key} is ${value}`);
    }
  });

  it("keeps the accessibility score on the 0 to 100 scale Lighthouse uses", () => {
    const { minAccessibilityScore } = loadBudget();
    assert.ok(minAccessibilityScore >= 95 && minAccessibilityScore <= 100, `${minAccessibilityScore}`);
  });
});

describe("reading a budget", () => {
  const good = { landingScriptBytes: 600000, landingImageBytes: 16384, tileImageBytes: 61440, fontBytes: 80000, minAccessibilityScore: 95 };
  const text = (change: Record<string, unknown>) => JSON.stringify({ ...good, ...change });

  it("accepts a complete budget", () => {
    assert.deepEqual(parseBudget(JSON.stringify(good)), good);
  });

  it("refuses text that is not JSON, or not an object", () => {
    for (const bad of ["", "not json", "[]", "null", "12"]) assert.throws(() => parseBudget(bad), /budget/i, bad);
  });

  it("refuses a missing limit, naming it", () => {
    const { fontBytes: _fontBytes, ...rest } = good;
    assert.throws(() => parseBudget(JSON.stringify(rest)), /fontBytes/);
  });

  it("refuses a limit that is zero, negative, fractional, not a number or not finite", () => {
    for (const bad of [0, -1, 1.5, "600000", null, true, Number.NaN]) {
      assert.throws(() => parseBudget(text({ landingScriptBytes: bad })), /landingScriptBytes/, String(bad));
    }
  });

  it("refuses a limit nobody reads, so a typo cannot hide a real one", () => {
    assert.throws(() => parseBudget(text({ landingScritBytes: 1 })), /landingScritBytes/);
  });

  it("refuses an accessibility score above 100", () => {
    assert.throws(() => parseBudget(text({ minAccessibilityScore: 101 })), /minAccessibilityScore/);
  });
});

describe("one source for the limits", () => {
  // The checks read the numbers from the file. A copy of a number in a test would drift from it.
  const readers: Array<[string, string, RegExp]> = [
    ["lib/landing-bundle.test.ts", "landingScriptBytes", /600_?000/],
    ["lib/fonts.test.ts", "fontBytes", /80 \* 1000/],
    ["lib/image-encode.test.ts", "tileImageBytes", /THUMB_LIMIT = 60 \* 1024/],
    ["e2e/landing.spec.ts", "landingScriptBytes", /600_?000/],
    ["e2e/landing.spec.ts", "fontBytes", /80 \* 1000/],
    ["e2e/landing.spec.ts", "minAccessibilityScore", /\b95\b/],
    ["e2e/landing.spec.ts", "landingImageBytes", /16_?384|16 \* 1024/],
  ];

  for (const [path, key, literal] of readers) {
    it(`${path} reads ${key} from the budget file and holds no copy of it`, () => {
      const text = source(path);
      assert.match(text, /loadBudget/, `${path} does not call loadBudget`);
      assert.ok(text.includes(`.${key}`), `${path} does not use budget.${key}`);
      assert.doesNotMatch(text, literal, `${path} still holds its own copy`);
    });
  }
});
