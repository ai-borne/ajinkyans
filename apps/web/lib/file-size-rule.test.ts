import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { MAX_LINES, needsSrpComment } from "./file-size-rule.ts";

const body = (count: number) => Array.from({ length: count }, (_, index) => `const line${index} = ${index};`).join("\n");
const reason = "/* eslint-disable max-lines -- SRP: one parser, splitting it would hide the grammar. */";

describe("file size rule", () => {
  it("allows a file of exactly 300 lines with no comment", () => {
    assert.equal(MAX_LINES, 300);
    assert.equal(needsSrpComment(body(300)), false);
  });

  it("flags a file over 300 lines that has no SRP explanation", () => {
    assert.equal(needsSrpComment(body(301)), true);
  });

  it("flags a long file whose comment never says why SRP stops the split", () => {
    assert.equal(needsSrpComment(`/* eslint-disable max-lines */\n${body(300)}`), true);
  });

  it("accepts a long file that opens with an SRP explanation", () => {
    assert.equal(needsSrpComment(`${reason}\n${body(300)}`), false);
  });

  it("ignores an SRP comment buried deep in the file", () => {
    assert.equal(needsSrpComment(`${body(301)}\n${reason}`), true);
  });
});

describe("every tracked source file", () => {
  it("stays within 300 lines or explains why SRP stops it being split", () => {
    const root = join(import.meta.dirname, "../../..");
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0");
    const offenders = tracked
      .filter((path) => /\.(ts|tsx|js|mjs|sql|css|yml)$/.test(path) && !path.includes("supabase/.temp/"))
      .filter((path) => needsSrpComment(readFileSync(join(root, path), "utf8")));
    assert.deepEqual(offenders, []);
  });
});
