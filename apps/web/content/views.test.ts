import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DISCLAIMER } from "./copy/index.ts";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

function visibleText(source: string): string[] {
  const hits: string[] = [];
  for (const match of source.matchAll(/>([^<>{}\n]+)</g)) {
    const text = match[1]?.replace(/\s+/g, " ").trim() ?? "";
    if (/[A-Za-z]/.test(text) && !/[();=]/.test(text)) hits.push(text);
  }
  return hits;
}

const SKIP = new Set(["node_modules", ".next", ".vinext", ".cloudflare", "dist"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") || path.endsWith(".tsx") ? [path] : [];
  });
}

describe("screen copy", () => {
  it("keeps the independence disclaimer as one sentence", () => {
    assert.equal(
      DISCLAIMER,
      "ajinkyans.com is an independent alumni-built archive and is not affiliated with Sainik School Satara or the Sainik Schools Society.",
    );
    const root = join(import.meta.dirname, "..");
    const product = sourceFiles(root).filter((path) => !path.endsWith(".test.ts") && !path.endsWith(".test.tsx"));
    const hits = product.filter((path) => readFileSync(path, "utf8").includes(DISCLAIMER));
    assert.deepEqual(
      hits.map((path) => path.slice(root.length + 1)),
      ["content/copy/common.ts"],
    );
    const renders = product.filter((path) => readFileSync(path, "utf8").includes("{DISCLAIMER}"));
    assert.deepEqual(
      renders.map((path) => path.slice(root.length + 1)),
      ["components/site-footer.tsx"],
    );
  });

  it("keeps user-visible sentences out of the views", () => {
    const root = join(import.meta.dirname, "..");
    const views = [...files(join(root, "app")), ...files(join(root, "components"))].filter(
      (path) => !path.includes(`${join("components", "ui")}/`) && !path.endsWith(".test.tsx"),
    );
    const offenders = views.flatMap((path) => visibleText(readFileSync(path, "utf8")).map((text) => `${path}: ${text}`));
    assert.deepEqual(offenders, []);
  });
});
