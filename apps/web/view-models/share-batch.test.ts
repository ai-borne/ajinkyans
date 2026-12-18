import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { openBatchShare } from "./share-batch.ts";
import { shareLink } from "../lib/whatsapp-share.ts";
import { readUploadHook } from "../lib/upload-hook-source.ts";

function setup() {
  const opened: { url: string; target: string; features: string }[] = [];
  return { opened, open: (url: string, target: string, features: string) => opened.push({ url, target, features }) };
}

describe("open batch share", () => {
  const link = shareLink({ count: 2, rawBatchYear: "1978", origin: "https://ajinkyans.com" });

  it("opens WhatsApp in one tap, without handing it this page", () => {
    const { open, opened } = setup();
    openBatchShare(link, open);
    assert.equal(opened.length, 1);
    assert.ok(opened[0]?.url.startsWith("https://wa.me/?text="));
    assert.equal(opened[0]?.target, "_blank");
    assert.match(opened[0]?.features ?? "", /noopener/);
    assert.match(opened[0]?.features ?? "", /noreferrer/);
  });

  it("opens nothing when there is no link", () => {
    const { open, opened } = setup();
    openBatchShare(null, open);
    assert.equal(opened.length, 0);
  });

  it("opens only WhatsApp's own address, never any other link it is handed", () => {
    const { open, opened } = setup();
    for (const bad of ["https://evil.example/?text=hi", "javascript:alert(1)", "//wa.me/?text=x", "http://wa.me/?text=x"]) openBatchShare(bad, open);
    assert.equal(opened.length, 0);
  });
});

describe("share boundary", () => {
  const root = join(import.meta.dirname, "..");
  const hook = readUploadHook(root);
  const model = readFileSync(join(root, "view-models/share-batch.ts"), "utf8");
  const lib = readFileSync(join(root, "lib/whatsapp-share.ts"), "utf8");

  it("is wired from the upload finish and counts only clear photographs", () => {
    assert.match(hook, /openBatchShare\(/);
    assert.match(hook, /finishedUpload\(/);
    assert.match(hook, /window\.location\.origin/);
    const outcome = readFileSync(join(root, "lib/upload-outcome.ts"), "utf8");
    assert.match(outcome, /shareCount/);
  });

  it("keeps secrets and logging out of the share code", () => {
    const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const source of [code(model), code(lib)]) {
      assert.doesNotMatch(source, /console\./);
      assert.doesNotMatch(source, /signed|token|photo\/|\/api\//i);
    }
    assert.doesNotMatch(model, /sonner/);
  });
});
