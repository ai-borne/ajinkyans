import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { iconPage, socialImagePage, type BrandInput } from "./brand-pages.ts";

const input: BrandInput = {
  colors: { background: "#112233", onBackground: "#fafafa", muted: "#eeeeee", accent: "#aa8800" },
  fonts: { sans: "file:///sans.woff2" },
  heading: { weight: 650, tracking: "-0.02em" },
  text: { name: "Ajinkyans", eyebrow: "Sainik School Satara alumni", tagline: "A private alumni archive of Sainik School Satara.", host: "ajinkyans.com", mark: "A" },
};

describe("socialImagePage", () => {
  const page = socialImagePage(input);

  it("is drawn at 1200 by 630", () => {
    assert.match(page, /width:\s*1200px/);
    assert.match(page, /height:\s*630px/);
  });

  it("holds the name, the eyebrow, the tagline and the address, all taken from what it was given", () => {
    for (const text of [input.text.name, input.text.eyebrow, input.text.tagline, input.text.host]) assert.ok(page.includes(text), text);
  });

  it("takes every colour from what it was given, and holds no other", () => {
    for (const colour of Object.values(input.colors)) assert.ok(page.includes(colour), colour);
    const used = new Set((page.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((value) => value.toLowerCase()));
    assert.deepEqual([...used].sort(), Object.values(input.colors).sort());
  });

  it("loads its one font from the file it was given, never from another site", () => {
    assert.ok(page.includes(input.fonts.sans));
    assert.doesNotMatch(page, /https?:\/\//);
  });

  it("sets the name in the same family as the rest, with the heading weight and tracking it was given, and no serif", () => {
    assert.match(page, /\.name\s*\{[^}]*font-family:\s*"Brand Sans"[^}]*font-weight:\s*650[^}]*letter-spacing:\s*-0\.02em/);
    assert.doesNotMatch(page, /Brand Serif|(?<!sans-)serif/i);
  });

  it("declares the heading weight inside the weight range of the font face it loads", () => {
    assert.match(page, /@font-face\s*\{[^}]*font-weight:\s*400 700/);
  });

  it("shows no photograph and no person: no image elements at all", () => {
    assert.doesNotMatch(page, /<img|<picture|<svg|background-image/i);
    const loaded = [...page.matchAll(/url\(\s*["']?([^"')]+)/g)].map((match) => match[1]);
    assert.deepEqual(loaded, [input.fonts.sans]);
  });

  it("writes text out safely, so a quote or a tag in the words cannot change the page", () => {
    const hostile = socialImagePage({ ...input, text: { ...input.text, tagline: `<script>alert("x")</script> & "more"` } });
    assert.doesNotMatch(hostile, /<script>/);
    assert.match(hostile, /&lt;script&gt;/);
  });
});

describe("iconPage", () => {
  it("rounds the corners of an ordinary icon and leaves them transparent", () => {
    const page = iconPage(input, { size: 192, shape: "rounded" });
    assert.match(page, /border-radius:\s*12\.5%/);
    assert.match(page, /width:\s*192px/);
  });

  it("fills a square icon edge to edge, which is what the phone's own mask and iPhones want", () => {
    for (const shape of ["maskable", "square"] as const) {
      const page = iconPage(input, { size: 180, shape });
      assert.doesNotMatch(page, /border-radius/);
      assert.match(page, /background:\s*#112233/);
    }
  });

  it("keeps a maskable icon's letter well inside the safe circle, and a plain icon's letter larger", () => {
    const size = (shape: "maskable" | "rounded") => Number(/font-size:\s*([\d.]+)px/.exec(iconPage(input, { size: 512, shape }))?.[1]);
    assert.ok(size("maskable") <= 512 * 0.5, "maskable letter should fit the 80% safe zone");
    assert.ok(size("rounded") > size("maskable"));
  });

  it("draws the letter it was given in the colours it was given", () => {
    const page = iconPage(input, { size: 512, shape: "maskable" });
    assert.ok(page.includes(">A<") && page.includes("#fafafa"));
  });

  it("sets the letter in the heading font, weight and tracking it was given, and no serif", () => {
    const page = iconPage(input, { size: 512, shape: "square" });
    assert.match(page, /\.icon\s*\{[^}]*font-family:\s*"Brand Sans"[^}]*font-weight:\s*650/);
    assert.doesNotMatch(page, /Brand Serif|(?<!sans-)serif/i);
  });
});
