import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { blend, contrastRatio, relativeLuminance } from "../lib/contrast.ts";
import { isThemed, parseTokens, resolveToken, THEMES, type Theme } from "../lib/css-tokens.ts";
import { NON_TEXT, nonTextPairs, TEXT, textPairs } from "./colour-pairs.ts";

// Every text and control pair, in both themes. The raw values come from app/globals.css, so a new colour that
// fails WCAG AA in either theme fails here.

const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));
const color = (role: string, theme: Theme): string => resolveToken(tokens, `--color-${role}`, theme);

// A role is any colour token that points at something, as opposed to a palette colour, which is a bare hex.
const roles = Object.entries(tokens)
  .filter(([name, value]) => name.startsWith("--color-") && !/^#[0-9a-f]{3,8}$/i.test(value))
  .map(([name]) => name.slice("--color-".length));
const isViewerRole = (role: string) => /^(on-)?viewer(-|$)/.test(role);
// Colours that carry no text and no control edge: the soft divider between areas, the dimmed page behind a sheet, and the tint a
// photograph shows while it loads. Google's mark is its own trademark, whose colours nobody may change; the words beside it say the same.
const decorative = new Set(["border-subtle", "scrim", "placeholder-1", "placeholder-2", "placeholder-3", "placeholder-4", "placeholder-5", "google-mark-red", "google-mark-blue", "google-mark-yellow", "google-mark-green"]);

for (const theme of THEMES) {
  describe(`${theme} theme contrast`, () => {
    for (const [fg, bg] of textPairs) {
      it(`text ${fg} on ${bg} reaches ${TEXT} to 1`, () => {
        const ratio = contrastRatio(color(fg, theme), color(bg, theme));
        assert.ok(ratio >= TEXT, `${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}`);
      });
    }

    for (const [fg, bg] of nonTextPairs) {
      it(`edge ${fg} on ${bg} reaches ${NON_TEXT} to 1`, () => {
        const ratio = contrastRatio(color(fg, theme), color(bg, theme));
        assert.ok(ratio >= NON_TEXT, `${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}`);
      });
    }
  });
}

describe("the two themes", () => {
  it("check every role that carries text or a control edge, so none can slip past the contrast test", () => {
    const checked = new Set([...textPairs, ...nonTextPairs].flat());
    const missed = roles.filter((role) => !checked.has(role) && !decorative.has(role));
    assert.deepEqual(missed, []);
  });

  it("make the page dark with light text in dark mode, and the reverse in light mode", () => {
    assert.ok(relativeLuminance(color("surface", "light")) > relativeLuminance(color("text", "light")));
    assert.ok(relativeLuminance(color("surface", "dark")) < relativeLuminance(color("text", "dark")));
    assert.ok(relativeLuminance(color("surface", "dark")) < 0.05, `dark page is ${color("surface", "dark")}`);
  });

  it("keep the sunken colour below the page and the raised colour above it in dark mode too", () => {
    const lum = (role: string) => relativeLuminance(color(role, "dark"));
    assert.ok(lum("surface-sunken") < lum("surface") && lum("surface") < lum("surface-raised"));
  });

  it("keep maroon for actions and brass for accents, lightened so they read on dark", () => {
    const [ar, ag, ab] = [1, 3, 5].map((i) => parseInt(color("action", "dark").slice(i, i + 2), 16)) as [number, number, number];
    assert.ok(ar > ag && ar > ab, `dark action ${color("action", "dark")} is not in the maroon family`);
    const [br, bg, bb] = [1, 3, 5].map((i) => parseInt(color("brass", "dark").slice(i, i + 2), 16)) as [number, number, number];
    assert.ok(br > bg && bg > bb, `dark brass ${color("brass", "dark")} is not brass`);
    assert.equal(color("action", "light").toLowerCase(), "#6b1d2a");
  });

  it("write each themed role once, as light-dark() over palette colours, with no raw value of its own", () => {
    for (const role of roles) {
      const value = tokens[`--color-${role}`] ?? "";
      if (!value.startsWith("light-dark(")) continue;
      assert.match(value, /^light-dark\(var\(--color-[\w-]+\), var\(--color-[\w-]+\)\)$/, `${role}: ${value}`);
    }
  });

  it("change the page's own roles between themes", () => {
    for (const role of ["surface", "surface-raised", "surface-sunken", "text", "text-muted", "heading", "accent", "action", "on-action", "border", "focus", "brass", "error"]) {
      assert.ok(isThemed(tokens, `--color-${role}`), `${role} is the same in both themes`);
    }
  });

  it("keep the photo viewer dark and identical in both themes", () => {
    const viewerRoles = roles.filter(isViewerRole);
    assert.ok(viewerRoles.length >= 8, viewerRoles.join(", "));
    for (const role of viewerRoles) {
      assert.equal(color(role, "light"), color(role, "dark"), `${role} changes with the theme`);
    }
    for (const theme of THEMES) assert.ok(contrastRatio(color("viewer", theme), "#000000") < 1.3, `viewer is not near-black in ${theme}`);
  });
});

describe("the app shell's colours", () => {
  const has = (list: readonly (readonly [string, string])[], fg: string, bg: string) => list.some(([f, b]) => f === fg && b === bg);
  const tones = [1, 2, 3, 4, 5].map((n) => `placeholder-${n}`);

  it("check the bell's count, the Add button, the sheet and the avatar's letters, in both themes", () => {
    const text: Array<[string, string]> = [
      ["on-badge", "badge"],
      ["on-fab", "fab"],
      ["text", "sheet"],
      ["text-muted", "sheet"],
      ["heading", "sheet"],
      ["action", "sheet"],
      ...tones.map((tone): [string, string] => ["text", tone]),
    ];
    for (const [fg, bg] of text) assert.ok(has(textPairs, fg, bg), `text pair ${fg} on ${bg} is not checked`);
    for (const [fg, bg] of [["fab", "surface"], ["border", "sheet"], ["focus", "sheet"]] as const) {
      assert.ok(has(nonTextPairs, fg, bg), `edge pair ${fg} on ${bg} is not checked`);
    }
  });

  it("dim the page behind a sheet with a dark scrim in both themes", () => {
    for (const theme of THEMES) assert.ok(relativeLuminance(color("scrim", theme)) < 0.05, `${theme} scrim is ${color("scrim", theme)}`);
  });
});

describe("the shade under the viewer's words and icons", () => {
  // It lies over whatever photograph is there, and white is the hardest one to read on.
  const shade = parseFloat(/^color-mix\(in srgb, var\(--color-viewer\) ([\d.]+)%, transparent\)$/.exec(tokens["--viewer-shade"] ?? "")?.[1] ?? "") / 100;
  const overWhite = blend(color("viewer", "light"), "#ffffff", shade);

  it("lets the photograph show through", () => {
    assert.ok(shade > 0.5 && shade < 0.9, `the shade is ${shade}`);
  });

  it("keeps the words and the plain icons readable over a white photograph", () => {
    for (const words of ["on-viewer", "on-viewer-muted"]) {
      const ratio = contrastRatio(color(words, "light"), overWhite);
      assert.ok(ratio >= TEXT, `${words} is ${ratio.toFixed(2)}`);
    }
    for (const mark of ["viewer-focus", "viewer-liked", "viewer-disabled"]) {
      const ratio = contrastRatio(color(mark, "light"), overWhite);
      assert.ok(ratio >= NON_TEXT, `${mark} is ${ratio.toFixed(2)}`);
    }
  });
});

describe("the two lines", () => {
  // A line that parts areas is a hint, so it need not reach 3 to 1; but it must be there to see.
  const SEEN = 1.2;
  const surfaces = ["surface", "surface-raised", "sheet"];

  it("can both be seen wherever they are drawn, in both themes", () => {
    for (const theme of THEMES) {
      for (const surface of surfaces) {
        const ratio = contrastRatio(color("border-subtle", theme), color(surface, theme));
        assert.ok(ratio >= SEEN, `${theme}: the soft divider on ${surface} is ${ratio.toFixed(2)}`);
        assert.ok(nonTextPairs.some(([line, behind]) => line === "border" && behind === surface), `border on ${surface} is not checked`);
      }
    }
  });

  it("are told apart: a control's line stands out from the page at least twice as much as the divider between areas", () => {
    for (const theme of THEMES) {
      for (const surface of surfaces) {
        const [soft, dark] = ["border-subtle", "border"].map((line) => contrastRatio(color(line, theme), color(surface, theme))) as [number, number];
        assert.ok(dark >= soft * 2, `${theme} on ${surface}: ${dark.toFixed(2)} against ${soft.toFixed(2)}`);
      }
    }
  });
});

describe("the liked heart", () => {
  it("is checked as a control edge on the page and in the viewer, in both themes", () => {
    for (const bg of ["surface", "surface-raised", "surface-sunken"]) {
      assert.ok(nonTextPairs.some(([f, b]) => f === "liked" && b === bg), `liked on ${bg} is not checked`);
    }
    for (const bg of ["viewer", "viewer-raised", "viewer-hover"]) {
      assert.ok(nonTextPairs.some(([f, b]) => f === "viewer-liked" && b === bg), `viewer-liked on ${bg} is not checked`);
    }
  });

  it("changes with the theme on the page, and stays the same in the always-dark viewer", () => {
    assert.ok(isThemed(tokens, "--color-liked"), "liked is the same in both themes");
    assert.equal(color("viewer-liked", "light"), color("viewer-liked", "dark"));
  });

  it("stands apart from the maroon used for actions, so a liked heart never reads as a button's fill", () => {
    for (const theme of THEMES) assert.notEqual(color("liked", theme), color("action", theme));
  });
});
