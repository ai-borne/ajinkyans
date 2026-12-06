import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DISCLAIMER } from "./copy.ts";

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

describe("screen copy", () => {
  it("keeps the independence disclaimer as one sentence", () => {
    assert.equal(
      DISCLAIMER,
      "ajinkyans.com is an independent alumni-built archive and is not affiliated with Sainik School Satara or the Sainik Schools Society.",
    );
  });

  it("keeps user-visible sentences out of the views", () => {
    const root = join(import.meta.dirname, "..");
    const views = [...files(join(root, "app")), ...files(join(root, "components"))].filter(
      (path) => !path.includes(`${join("components", "ui")}/`),
    );
    const offenders = views.flatMap((path) => visibleText(readFileSync(path, "utf8")).map((text) => `${path}: ${text}`));
    assert.deepEqual(offenders, []);
  });
});
