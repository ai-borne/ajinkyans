import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles } from "./source-files.ts";

// Sunil's decision: the landing page shows the real figures from public_counts() and nothing else. These files carry
// the figures from the database to the screen. They may hold no number but 0 and 1 (no floor, no head start, no
// multiplier) and do no arithmetic on a count, so whatever the screen says is what the database returned.
const root = join(import.meta.dirname, "..");
const COUNT_FILES = ["lib/public-counts-server.ts", "lib/landing-counts.ts", "components/landing-counts.tsx", "app/(public)/page.tsx"];

const read = (path: string) => readFileSync(join(root, path), "utf8");

// The code alone: comments and quoted text (class names, paths) are not where a figure could be changed.
const codeOnly = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');

const NUMBER = /(?<![\w.$])(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?n?)(?![\w$])/gi;
const COUNT = String.raw`(?:counts|alumni|batches)\b`;
const ARITHMETIC = new RegExp(String.raw`${COUNT}(?:\.\w+)?\s*(?:[-+*/%]|\*\*)|(?:[-+*/%]|\*\*)\s*\(?\s*${COUNT}|\bMath\.|\+\+|--(?!>)`);

describe("the files that carry the counts to the landing page", () => {
  for (const path of COUNT_FILES) {
    const code = codeOnly(read(path));

    it(`${path} holds no number other than 0 and 1`, () => {
      const others = [...code.matchAll(NUMBER)].map((match) => match[0]).filter((text) => text !== "0" && text !== "1");
      assert.deepEqual(others, []);
    });

    it(`${path} does no arithmetic on a count`, () => {
      const lines = code.split("\n").filter((line) => ARITHMETIC.test(line));
      assert.deepEqual(lines, []);
    });
  }

  it("the guard itself catches a head start, a multiplier and a floor", () => {
    for (const bad of ["alumni + 100", "counts.alumni * 2", "Math.max(counts.batches, 10)", "50 + alumni", "batches++"]) {
      const caught = ARITHMETIC.test(bad) || [...bad.matchAll(NUMBER)].some((match) => match[0] !== "0" && match[0] !== "1");
      assert.ok(caught, bad);
    }
  });
});

describe("where the counts come from", () => {
  it("are read on the server with the public anonymous key, never the service key or a visitor's session", () => {
    const server = read("lib/public-counts-server.ts");
    assert.match(server, /SUPABASE_ANON_KEY/);
    assert.match(server, /fetchPublicCounts\(/);
    for (const name of ["SERVICE_ROLE", "createServiceClient", "createSupabaseServer", "cookies", "headers", '"use client"']) {
      assert.equal(server.includes(name), false, `lib/public-counts-server.ts has ${name}`);
    }
  });

  it("are made into RealCounts by the parse alone: nothing in the app casts or builds one", () => {
    const offenders = appSourceFiles(root).filter((path) => /as\s+RealCounts\b|<RealCounts>/.test(read(relative(root, path))));
    assert.deepEqual(offenders.map((path) => relative(root, path)), []);
  });

  it("reach the screen as they are: the page hands the server's answer straight to the counts line", () => {
    const page = read("app/(public)/page.tsx");
    assert.match(page, /readPublicCounts\(\)/);
    assert.match(page, /<LandingCounts counts=\{counts\} \/>/);
  });
});
