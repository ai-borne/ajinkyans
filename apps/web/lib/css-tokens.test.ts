import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isThemed, parseTokens, pixels, resolveToken } from "./css-tokens.ts";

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

const themed = `
@theme {
  --color-paper: #ffffff;
  --color-coal: #000000;
  --color-ink: light-dark(var(--color-coal), var(--color-paper));
  --color-link: var(--color-ink);
  --color-fixed: var(--color-coal);
  --color-mixed: light-dark(#111111, var(--color-link));
}
`;

describe("resolveToken with a theme", () => {
  const tokens = parseTokens(themed);

  it("picks the light or the dark side of light-dark(), light by default", () => {
    assert.equal(resolveToken(tokens, "--color-ink"), "#000000");
    assert.equal(resolveToken(tokens, "--color-ink", "light"), "#000000");
    assert.equal(resolveToken(tokens, "--color-ink", "dark"), "#ffffff");
  });

  it("follows a role that points at a themed role", () => {
    assert.equal(resolveToken(tokens, "--color-link", "dark"), "#ffffff");
  });

  it("leaves a plain value the same in both themes", () => {
    assert.equal(resolveToken(tokens, "--color-fixed", "light"), "#000000");
    assert.equal(resolveToken(tokens, "--color-fixed", "dark"), "#000000");
  });

  it("handles a side that is a literal and a side that is a reference", () => {
    assert.equal(resolveToken(tokens, "--color-mixed", "light"), "#111111");
    assert.equal(resolveToken(tokens, "--color-mixed", "dark"), "#ffffff");
  });

  it("says which roles change with the theme", () => {
    assert.equal(isThemed(tokens, "--color-ink"), true);
    assert.equal(isThemed(tokens, "--color-link"), true);
    assert.equal(isThemed(tokens, "--color-fixed"), false);
    assert.equal(isThemed(tokens, "--color-paper"), false);
  });

  it("rejects a light-dark() that does not have exactly two sides", () => {
    assert.throws(() => resolveToken({ "--x": "light-dark(#000000)" }, "--x"), /two/i);
    assert.throws(() => resolveToken({ "--x": "light-dark(#000, #111, #222)" }, "--x"), /two/i);
  });
});

const wider = `
@theme { --spacing-edge: 16px; --text-top: 1rem; --text-big: 2rem; }
@utility lift { @media (width >= 48rem) { bottom: 0; } }
@layer base {
  @media (width >= 48rem) {
    :root { --spacing-edge: 24px; --text-top: var(--text-big); }
  }
  @media (width >= 64rem) {
    :root { --spacing-edge: 32px; }
  }
}
`;

describe("parseTokens at a width", () => {
  const edge = (width?: number) => resolveToken(parseTokens(wider, width), "--spacing-edge");

  it("gives a phone's value unless told how wide the screen is", () => {
    assert.equal(edge(), "16px");
    assert.equal(edge(767), "16px");
  });

  it("gives the value of the widest step the screen reaches, from its first pixel on", () => {
    assert.equal(edge(768), "24px");
    assert.equal(edge(1023), "24px");
    assert.equal(edge(1024), "32px");
  });

  it("follows a reference made at that width, and keeps a narrower step's value where no wider one changes it", () => {
    assert.equal(resolveToken(parseTokens(wider, 1366), "--text-top"), "2rem");
    assert.equal(resolveToken(parseTokens(wider, 360), "--text-top"), "1rem");
  });
});

describe("pixels", () => {
  it("reads px and rem, and fails loudly on anything else", () => {
    assert.equal(pixels("48px"), 48);
    assert.equal(pixels("1.625rem"), 26);
    assert.throws(() => pixels("50%"), /50%/);
  });
});
