import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseTokens, resolveToken } from "./css-tokens.ts";

const css = `
@import "tailwindcss";
@theme {
  --color-a: #112233; /* palette */
  --color-b: var(--color-a);
  --color-c: var(--color-b);
  --text-base: 1.0625rem;
}
:root { --other: 4px; }
body { color: var(--color-c); }
`;

describe("parseTokens", () => {
  it("collects custom properties from @theme and :root and ignores comments", () => {
    const tokens = parseTokens(css);
    assert.equal(tokens["--color-a"], "#112233");
    assert.equal(tokens["--text-base"], "1.0625rem");
    assert.equal(tokens["--other"], "4px");
  });

  it("does not treat a var() use inside a rule as a declaration", () => {
    assert.equal(Object.keys(parseTokens(css)).length, 5);
  });
});

describe("resolveToken", () => {
  it("follows var() references down to the raw value", () => {
    assert.equal(resolveToken(parseTokens(css), "--color-c"), "#112233");
  });

  it("fails loudly on a missing token or a loop", () => {
    assert.throws(() => resolveToken(parseTokens(css), "--nope"), /--nope/);
    assert.throws(() => resolveToken({ "--x": "var(--y)", "--y": "var(--x)" }, "--x"), /loop/i);
  });
});
