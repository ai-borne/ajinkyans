import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blend, contrastRatio, parseHex, relativeLuminance, toRgbText } from "./contrast.ts";

describe("parseHex", () => {
  it("reads six and three digit colours, with or without capitals", () => {
    assert.deepEqual(parseHex("#6b1d2a"), [107, 29, 42]);
    assert.deepEqual(parseHex("#FBF7F0"), [251, 247, 240]);
    assert.deepEqual(parseHex("#fff"), [255, 255, 255]);
  });

  it("rejects anything that is not a hex colour", () => {
    for (const bad of ["red", "#12", "#12345", "6b1d2a", "#gggggg", "rgb(0,0,0)", ""]) {
      assert.throws(() => parseHex(bad), /colour/i, bad);
    }
  });
});

describe("relativeLuminance (WCAG 2.x)", () => {
  it("is 0 for black and 1 for white", () => {
    assert.equal(relativeLuminance("#000000"), 0);
    assert.equal(relativeLuminance("#ffffff"), 1);
  });

  it("matches the published value for mid grey", () => {
    assert.ok(Math.abs(relativeLuminance("#808080") - 0.2159) < 0.0005);
  });
});

describe("contrastRatio (WCAG 2.x)", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    assert.equal(contrastRatio("#000000", "#ffffff"), 21);
    assert.equal(contrastRatio("#6b1d2a", "#6b1d2a"), 1);
  });

  it("does not depend on which colour is the text", () => {
    assert.equal(contrastRatio("#6b1d2a", "#fbf7f0"), contrastRatio("#fbf7f0", "#6b1d2a"));
  });

  it("matches the well known 4.5 to 1 boundary for grey on white", () => {
    const pass = contrastRatio("#767676", "#ffffff");
    const fail = contrastRatio("#777777", "#ffffff");
    assert.ok(pass >= 4.5 && pass < 4.6, `#767676 gave ${pass}`);
    assert.ok(fail < 4.5 && fail > 4.4, `#777777 gave ${fail}`);
  });

  it("matches the published ratio for blue on white", () => {
    const ratio = contrastRatio("#0000ff", "#ffffff");
    assert.ok(Math.abs(ratio - 8.59) < 0.01, `got ${ratio}`);
  });
});

describe("blend", () => {
  it("returns the background at 0 and the foreground at 1", () => {
    assert.equal(blend("#6b1d2a", "#ffffff", 0), "#ffffff");
    assert.equal(blend("#6b1d2a", "#ffffff", 1), "#6b1d2a");
  });

  it("mixes a translucent colour over its background", () => {
    assert.equal(blend("#000000", "#ffffff", 0.5), "#808080");
  });

  it("refuses an opacity outside 0 to 1", () => {
    assert.throws(() => blend("#000", "#fff", 1.5), /opacity/i);
  });
});

describe("today's failing pairs, before the Phase 2 tokens", () => {
  // The old values are written out here on purpose: they prove the function reproduces
  // the numbers the plan quotes. The new tokens are held to the rules in design-tokens.test.ts.
  it("measures the old input border, placeholder and brass text as failures", () => {
    const border = contrastRatio(blend("#6b1d2a", "#ffffff", 0.2), "#ffffff");
    const placeholder = contrastRatio(blend("#1c1917", "#ffffff", 0.4), "#ffffff");
    const brass = contrastRatio("#a6854e", "#fbf7f0");
    assert.ok(Math.abs(border - 1.46) < 0.05, `border ${border}`);
    assert.ok(Math.abs(placeholder - 2.5) < 0.1, `placeholder ${placeholder}`);
    assert.ok(Math.abs(brass - 3.2) < 0.1, `brass ${brass}`);
  });
});

describe("toRgbText", () => {
  it("writes a hex colour the way a browser reports it", () => {
    assert.equal(toRgbText("#fbf7f0"), "rgb(251, 247, 240)");
    assert.equal(toRgbText("#000"), "rgb(0, 0, 0)");
  });

  it("rejects what is not a hex colour", () => {
    assert.throws(() => toRgbText("red"), /Not a hex colour/);
  });
});
