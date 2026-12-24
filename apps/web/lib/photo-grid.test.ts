import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseTokens } from "./css-tokens.ts";

const root = join(import.meta.dirname, "..");
const read = (file: string) => readFileSync(join(root, "app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = read("utilities.css");
const utility = (name: string) => new RegExp(`@utility ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1] ?? "";

// The photograph grid is a rule of the stylesheet and nothing else, so it stands before any script has run. The browser tests
// (e2e/member-first-response.spec.ts) measure the squares it makes.
describe("the photograph grid", () => {
  it("is three squares across a phone, and four and five as the room it is given widens, never fewer", () => {
    const steps = [...utility("photo-grid").matchAll(/(?:@container \(width >= (\d+)px\) \{\s*)?grid-template-columns: repeat\((\d), minmax\(0, 1fr\)\)/g)];
    assert.deepEqual(steps.map(([, from, columns]) => [Number(from ?? 0), Number(columns)]), [[0, 3], [600, 4], [1024, 5]]);
  });

  it("measures the room itself, so the same grid works in any column of any screen", () => {
    assert.match(utility("photo-grid-room"), /container-type: inline-size/);
  });

  it("has one thin gap, from a token", () => {
    assert.match(utility("photo-grid"), /gap: var\(--spacing-photo-gap\)/);
    assert.equal(parseTokens(read("globals.css"))["--spacing-photo-gap"], "2px");
  });

  it("is what both the photographs and their placeholders are set on, with no sizes worked out in script", () => {
    for (const file of ["components/photograph-gallery.tsx", "components/archive-skeleton.tsx"]) {
      const source = readFileSync(join(root, file), "utf8");
      assert.match(source, /photo-grid-room/, file);
      assert.match(source, /photo-grid\b(?!-)/, file);
      assert.doesNotMatch(source, /style=/, file);
    }
  });
});
