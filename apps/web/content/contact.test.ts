import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { filesUnder, guardedSourceFiles, isTestFile } from "../lib/source-files.ts";
import { CONTACT_EMAIL, contactHref } from "./contact.ts";

const webRoot = join(import.meta.dirname, "..");
const coreSource = join(webRoot, "..", "..", "packages", "core", "src");
const isCode = (name: string) => (name.endsWith(".ts") || name.endsWith(".tsx")) && !isTestFile(name);

describe("the contact address", () => {
  it("is one plain email address", () => {
    assert.match(CONTACT_EMAIL, /^[a-z0-9.]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/);
  });

  it("is written once, in content/contact.ts, and every page takes it from there", () => {
    const source = [...guardedSourceFiles(webRoot), ...filesUnder(join(webRoot, "content"), isCode), ...filesUnder(coreSource, isCode)];
    const hits = source.filter((path) => readFileSync(path, "utf8").includes(CONTACT_EMAIL)).map((path) => path.slice(webRoot.length + 1));
    assert.deepEqual(hits, ["content/contact.ts"]);
  });

  it("is offered as a mailto: link built from the one address", () => {
    assert.equal(contactHref, `mailto:${CONTACT_EMAIL}`);
  });
});
