import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseTokens, resolveToken } from "./css-tokens.ts";
import { loadBudget } from "./performance-budget.ts";

const root = join(import.meta.dirname, "..");
const fontsDir = join(root, "public/fonts");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const budget = loadBudget();

const woff2 = existsSync(fontsDir) ? readdirSync(fontsDir).filter((name) => name.endsWith(".woff2")).sort() : [];

function fontFaces(): string[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1] ?? "");
}

describe("self-hosted fonts", () => {
  it("ships Source Serif 4 and Inter as WOFF2 files", () => {
    assert.equal(woff2.length, 2, `found ${woff2.join(", ") || "none"}`);
    assert.ok(woff2.some((name) => name.startsWith("source-serif-4")));
    assert.ok(woff2.some((name) => name.startsWith("inter")));
  });

  it("makes real WOFF2 files, not renamed copies of something else", () => {
    for (const name of woff2) {
      assert.equal(readFileSync(join(fontsDir, name)).subarray(0, 4).toString("latin1"), "wOF2", name);
    }
  });

  it("stays within the font budget for both files together", () => {
    const total = woff2.reduce((sum, name) => sum + statSync(join(fontsDir, name)).size, 0);
    assert.ok(total > 0 && total < budget.fontBytes, `fonts weigh ${total} bytes, the budget is ${budget.fontBytes}`);
  });

  it("ships the open font licence for each family", () => {
    for (const name of ["OFL-Inter.txt", "OFL-Source-Serif-4.txt"]) {
      const path = join(fontsDir, name);
      assert.ok(existsSync(path), `${name} is missing`);
      assert.match(readFileSync(path, "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/);
    }
  });

  it("records a SHA-256 for every file, and the files still match it", () => {
    const sums = readFileSync(join(fontsDir, "SHA256SUMS"), "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split(/\s+/) as [string, string]);
    const recorded = new Map(sums.map(([hash, name]) => [name, hash]));
    for (const name of [...woff2, "OFL-Inter.txt", "OFL-Source-Serif-4.txt"]) {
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

  it("puts the fonts first in the sans and serif stacks, with system fallbacks", () => {
    const tokens = parseTokens(css);
    assert.match(resolveToken(tokens, "--font-sans"), /^"Inter"[^;]*sans-serif$/);
    assert.match(resolveToken(tokens, "--font-serif"), /^"Source Serif 4"[^;]*serif$/);
  });
});

const SKIP = new Set(["node_modules", ".next", ".vinext", ".cloudflare", "dist"]);

function everyFile(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return everyFile(path);
    return /\.(tsx?|css|mjs|html|json|webmanifest)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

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
