import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseTokens, resolveToken } from "./css-tokens.ts";
import { loadBudget } from "./performance-budget.ts";
import { filesUnder } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const fontsDir = join(root, "public/fonts");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const budget = loadBudget();
const tokens = parseTokens(css);

const woff2 = existsSync(fontsDir) ? readdirSync(fontsDir).filter((name) => name.endsWith(".woff2")).sort() : [];

function fontFaces(): string[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1] ?? "");
}

describe("self-hosted fonts", () => {
  it("ships one family, Inter, as a single variable WOFF2 file", () => {
    assert.deepEqual(woff2, ["inter-latin.woff2"]);
  });

  it("leaves no other font file behind: no serif, no second family, no stray licence", () => {
    const left = readdirSync(fontsDir).filter((name) => !["inter-latin.woff2", "OFL-Inter.txt", "SHA256SUMS", "SOURCES.md"].includes(name));
    assert.deepEqual(left, []);
  });

  it("makes real WOFF2 files, not renamed copies of something else", () => {
    for (const name of woff2) {
      assert.equal(readFileSync(join(fontsDir, name)).subarray(0, 4).toString("latin1"), "wOF2", name);
    }
  });

  it("stays within the font budget", () => {
    const total = woff2.reduce((sum, name) => sum + statSync(join(fontsDir, name)).size, 0);
    assert.ok(total > 0 && total < budget.fontBytes, `fonts weigh ${total} bytes, the budget is ${budget.fontBytes}`);
  });

  it("ships the open font licence for Inter", () => {
    const path = join(fontsDir, "OFL-Inter.txt");
    assert.ok(existsSync(path), "OFL-Inter.txt is missing");
    assert.match(readFileSync(path, "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/);
  });

  it("records a SHA-256 for every file, and nothing else, and the files still match it", () => {
    const sums = readFileSync(join(fontsDir, "SHA256SUMS"), "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split(/\s+/) as [string, string]);
    const recorded = new Map(sums.map(([hash, name]) => [name, hash]));
    assert.deepEqual([...recorded.keys()].sort(), [...woff2, "OFL-Inter.txt"].sort());
    for (const name of [...woff2, "OFL-Inter.txt"]) {
      const actual = createHash("sha256").update(readFileSync(join(fontsDir, name))).digest("hex");
      assert.equal(recorded.get(name), actual, `${name} does not match SHA256SUMS`);
    }
  });
});

describe("font declarations", () => {
  it("declares one @font-face per file, served from the app's own /fonts path", () => {
    const faces = fontFaces();
    assert.equal(faces.length, woff2.length);
    for (const name of woff2) {
      assert.ok(faces.some((face) => face.includes(`url("/fonts/${name}")`)), `${name} has no @font-face`);
    }
  });

  it("uses font-display: swap on every face, so text shows at once", () => {
    for (const face of fontFaces()) assert.match(face, /font-display:\s*swap/);
  });

  it("limits each face to Latin letters", () => {
    for (const face of fontFaces()) assert.match(face, /unicode-range:\s*U\+0020-007E/);
  });

  it("puts Inter first in the sans stack, with system fallbacks", () => {
    assert.match(resolveToken(tokens, "--font-sans"), /^"Inter"[^;]*sans-serif$/);
  });
});

describe("one family for headings and body", () => {
  it("sets headings in the same Inter stack, through a heading font token", () => {
    assert.equal(resolveToken(tokens, "--font-heading"), resolveToken(tokens, "--font-sans"));
  });

  it("makes headings stand out by weight and tracking tokens, not by a second family", () => {
    const weight = Number(resolveToken(tokens, "--heading-weight"));
    assert.ok(weight >= 600 && weight <= 700, `heading weight ${weight} is outside what the font file covers and still looks heavier than body`);
    const tracking = resolveToken(tokens, "--heading-tracking");
    const match = /^(-[\d.]+)em$/.exec(tracking);
    assert.ok(match, `heading tracking is "${tracking}", expected a negative em value`);
    assert.ok(Number(match[1]) >= -0.05 && Number(match[1]) < 0, `heading tracking ${tracking} is too loose or too tight`);
  });

  it("applies them to h1, h2 and h3 and to the brand name, from one heading style", () => {
    assert.match(readFileSync(join(root, "app/utilities.css"), "utf8"), /@utility type-heading\s*\{[^}]*font-family:\s*var\(--font-heading\)[^}]*font-weight:\s*var\(--heading-weight\)[^}]*letter-spacing:\s*var\(--heading-tracking\)/);
    assert.match(css, /h1,\s*h2,\s*h3\s*\{[^}]*@apply type-heading/);
    assert.match(readFileSync(join(root, "components/header-bar.tsx"), "utf8"), /type-heading/);
  });

  it("keeps the heading weight inside the file's weight range", () => {
    const range = /font-weight:\s*(\d+)\s+(\d+)/.exec(fontFaces()[0] ?? "");
    assert.ok(range, "the @font-face has no weight range");
    const weight = Number(resolveToken(tokens, "--heading-weight"));
    assert.ok(weight >= Number(range[1]) && weight <= Number(range[2]));
  });
});

describe("no trace of the old serif", () => {
  const files = filesUnder(root, (name) => /\.(tsx?|css|mjs|js|html|json|md|webmanifest|svg|txt)$/.test(name) && !name.endsWith(".test.ts") && !name.endsWith(".test.tsx") && name !== "SHA256SUMS");
  const mine = files.filter((path) => !/(^|\/)(dist|test-results|node_modules)\//.test(path.slice(root.length + 1)) && !path.endsWith("tsconfig.tsbuildinfo"));

  it("is not named in any source, stylesheet, script, asset or note", () => {
    // The one allowed mention is the line in globals.css that switches Tailwind's own default serif stack off.
    const text = (path: string) => readFileSync(path, "utf8").replace("--font-serif: initial;", "");
    const offenders = mine.filter((path) => /source[ -]serif|font-serif|Brand Serif|--font-serif|Georgia/i.test(text(path)));
    assert.deepEqual(offenders.map((path) => path.slice(root.length + 1)), []);
  });

  it("switches Tailwind's default serif stack off, so no serif font can be asked for", () => {
    assert.equal(tokens["--font-serif"], "initial");
  });

  it("is not in the service worker's list of files to keep", () => {
    assert.doesNotMatch(readFileSync(join(root, "public/sw.js"), "utf8"), /source-serif/);
  });
});

const everyFile = (dir: string) => filesUnder(dir, (name) => /\.(tsx?|css|mjs|html|json|webmanifest)$/.test(name) && !name.endsWith(".test.ts"));

describe("no outside font requests", () => {
  it("never mentions Google Fonts or another font host in the app", () => {
    const offenders = everyFile(root).filter((path) =>
      /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit|fonts\.bunny|cdn\.jsdelivr|unpkg\.com|next\/font\/google/.test(
        readFileSync(path, "utf8"),
      ),
    );
    assert.deepEqual(offenders.map((path) => path.slice(root.length + 1)), []);
  });

  it("loads every @font-face url from the app itself, never from another site", () => {
    for (const match of css.matchAll(/url\(([^)]+)\)/g)) {
      const target = (match[1] ?? "").replace(/["']/g, "");
      assert.ok(target.startsWith("/fonts/"), `${target} is not served from /fonts`);
    }
  });
});
