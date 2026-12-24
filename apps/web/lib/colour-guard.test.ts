import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { findHardcodedColours, rawPaletteClass, paletteStems } from "./colour-guard.ts";
import { parseTokens } from "./css-tokens.ts";
import { guardedSourceFiles } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const tokens = parseTokens(readFileSync(join(root, "app/globals.css"), "utf8"));

// Every bad example is joined from parts: Tailwind reads test files too, and a whole class name written here would ship in the CSS.
const bad = (...parts: string[]) => parts.join("");
const relative = (path: string) => path.slice(root.length + 1);
const rules = (source: string) => findHardcodedColours(source, tokens).map((hit) => hit.rule);

describe("the hard-coded colour guard finds", () => {
  it("a hex colour of any length, in a string, a class or a style", () => {
    for (const source of [bad("const c = '#", "fff';"), bad("const c = '#", "fffa';"), bad("const c = '#", "6b1d2a';"), bad("const c = '#", "6b1d2a80';"), bad('<p className="bg-[#', 'fff]">'), bad("style={{ color: '#", "abc' }}")]) {
      assert.deepEqual(rules(source), ["colour literal"], source);
    }
  });

  it("rgb, hsl, hwb, lab, lch, oklab, oklch and color() functions", () => {
    const samples = ["rgb(0 0 0)", "rgba(0, 0, 0, 0.5)", "hsl(0 0% 0%)", "hsla(0, 0%, 0%, 0.5)", "hwb(0 0% 0%)", "lab(0 0 0)", "lch(0 0 0)", "oklab(0 0 0)", "oklch(0 0 0)", "color(srgb 1 0 0)", "color-mix(in srgb, red, blue)", "light-dark(black, white)"];
    for (const sample of samples) assert.deepEqual(rules(bad('const c = "', sample, '";')), ["colour literal"], sample);
  });

  it("a colour name given to a style property or an svg paint attribute", () => {
    for (const source of [bad("style={{ colo", "r: 'red' }}"), bad("style={{ backgroundColo", 'r: "white" }}'), bad("<path fi", 'll="black" />'), bad("<path stro", "ke='teal' />"), bad("const style = { borderColo", "r: `blue` };")]) {
      assert.deepEqual(rules(source), ["colour name"], source);
    }
  });

  it("a raw palette name in a class, with any variant or opacity", () => {
    const cls = (utility: string, colour: string) => `<p className="${utility}-${colour}">`;
    for (const [utility, colour] of [["text", "maroon-950"], ["bg", "white"], ["hover:bg", "cream-100"], ["border", "ink-900/20"], ["to", "black"], ["ring", "red-500"]] as const) {
      assert.deepEqual(rules(cls(utility, colour)), ["raw palette class"], cls(utility, colour));
    }
  });

  it("a dark: or light: variant, because a role already changes with the theme and a component must not pick sides", () => {
    for (const source of [bad('<p className="da', 'rk:bg-surface">'), bad('<p className="md:da', 'rk:text-text">'), bad('<p className="li', 'ght:bg-surface">'), bad("<p className={cn('x', 'da", "rk:border-border')}>")]) {
      assert.deepEqual(rules(source), ["theme variant"], source);
    }
  });

  it("reports the line number of each hit", () => {
    const hits = findHardcodedColours(bad("one\ntwo '#", "fff'\nthree"), tokens);
    assert.deepEqual(hits.map((hit) => hit.line), [2]);
  });
});

describe("the hard-coded colour guard leaves alone", () => {
  it("roles, currentColor, transparent, and a var() of a token", () => {
    for (const source of [
      '<p className="bg-surface text-text border-border">',
      '<p className="text-text-muted bg-viewer-raised border-border-subtle ring-viewer-focus">',
      '<svg fill="currentColor" stroke="none">',
      "style={{ color: 'var(--color-text)', background: 'transparent' }}",
      '<p className="border-brass/40 bg-action/10">',
      "const id = 'to-the-point'; const word = 'colour';",
      '<p className="dark-room-light">',
      "const url = 'https://example.test/#section';",
      "const shade = color('action'); const bg = color(name);",
      "const hash = '#header';",
    ]) {
      assert.deepEqual(rules(source), [], source);
    }
  });

  it("a colour mentioned in a comment, which is words and not a style", () => {
    assert.deepEqual(rules("// the page is " + "#fff" + " in light mode\n/* " + "rgb(0 0 0)" + " */\n * " + "hsl(0 0% 0%)" + "\nconst a = 1; // was " + "#000"), []);
  });

  it("an issue number or an anchor that only looks like hex (it needs 3, 4, 6 or 8 hex digits and a word edge)", () => {
    assert.deepEqual(rules("// see issue #12 and #12345 and #1234567"), []);
  });
});

describe("the palette the guard knows", () => {
  it("is read from globals.css, so a new palette colour is guarded without touching the guard", () => {
    for (const stem of ["maroon", "cream", "ink", "gold", "night", "white", "stone", "slate", "sand", "rose", "sage", "mist"]) {
      assert.ok(paletteStems(tokens).has(stem), stem);
    }
    assert.match(bad("text-", "maroon-950"), rawPaletteClass(tokens));
  });

  it("is not tripped by role names that share a word with it", () => {
    for (const good of ["bg-surface", "text-text-muted", "bg-viewer-raised", "border-border-subtle", "text-heading", "ring-viewer-focus", "bg-surface-sunken", "text-on-viewer-muted", "border-brass/40", "to-the-point"]) {
      assert.doesNotMatch(good, rawPaletteClass(tokens), good);
    }
  });
});

describe("every file the app and its scripts ship", () => {
  const files = guardedSourceFiles(root);

  it("covers pages, components, helpers, view-models, scripts and browser tests", () => {
    const names = files.map((path) => path.slice(root.length + 1));
    for (const expected of ["app/layout.tsx", "components/ui/button.tsx", "lib/theme.ts", "view-models/use-theme.ts", "scripts/brand-images.ts", "e2e/lighthouse.ts"]) {
      assert.ok(names.includes(expected), `${expected} is not scanned`);
    }
    assert.ok(!names.some((name) => /\.test\.tsx?$/.test(name)), "a test file is scanned");
  });

  // The one file that turns a colour it is handed into CSS text (rgb(...)) for the tests. It chooses no colour.
  const colourTooling = ["lib/contrast.ts"];

  it("hard-code no colour, no raw palette class, and no dark: or light: variant", () => {
    assert.equal(colourTooling.length, 1, "the exemption list must stay this short");
    const offenders = files.filter((path) => !colourTooling.includes(relative(path))).flatMap((path) =>
      findHardcodedColours(readFileSync(path, "utf8"), tokens).map((hit) => `${path.slice(root.length + 1)}:${hit.line} (${hit.rule})`),
    );
    assert.deepEqual(offenders, []);
  });
});

describe("app/globals.css", () => {
  const css = readFileSync(join(root, "app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("holds a raw colour only in a palette entry: a --color-name or --color-name-number custom property set to a hex", () => {
    const stray = css
      .split("\n")
      .map((text, index) => ({ text, line: index + 1 }))
      .filter(({ text }) => /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/.test(text))
      .filter(({ text }) => !/^\s*--color-[a-z]+(?:-\d+)?:\s*#[0-9a-fA-F]{6};\s*$/.test(text));
    assert.deepEqual(stray, []);
  });
});

describe("app/utilities.css", () => {
  const css = readFileSync(join(root, "app/utilities.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("holds no colour of its own, only roles from globals.css", () => {
    assert.deepEqual(findHardcodedColours(css, tokens), []);
    assert.doesNotMatch(css, /--color-[a-z-]+:/);
  });
});
