import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { SHARE_TOAST_MS, offerBatchShare, type ShareDeps } from "./share-batch.ts";
import { readUploadHook } from "../lib/upload-hook-source.ts";

type Call = { message: string; action: { label: string; onClick: () => void }; duration: number };

function setup() {
  const toasts: Call[] = [];
  const opened: { url: string; target: string; features: string }[] = [];
  const deps: ShareDeps = {
    notify: (message, options) => toasts.push({ message, ...options }),
    open: (url, target, features) => opened.push({ url, target, features }),
  };
  return { deps, toasts, opened };
}

describe("offer batch share", () => {
  it("offers one button after clear photographs were added", () => {
    const { deps, toasts, opened } = setup();
    offerBatchShare({ count: 2, rawBatchYear: "1978", origin: "https://ajinkyans.com" }, deps);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.message, copy.share.prompt);
    assert.equal(toasts[0]?.action.label, copy.share.button);
    assert.equal(toasts[0]?.duration, SHARE_TOAST_MS);
    assert.equal(opened.length, 0, "nothing opens until the member taps");
  });

  it("opens WhatsApp in one tap, without handing it this page", () => {
    const { deps, toasts, opened } = setup();
    offerBatchShare({ count: 2, rawBatchYear: "1978", origin: "https://ajinkyans.com" }, deps);
    toasts[0]?.action.onClick();
    assert.equal(opened.length, 1);
    assert.ok(opened[0]?.url.startsWith("https://wa.me/?text="));
    assert.equal(opened[0]?.target, "_blank");
    assert.match(opened[0]?.features ?? "", /noopener/);
    assert.match(opened[0]?.features ?? "", /noreferrer/);
  });

  it("stays silent when nothing is visible yet or the origin is unusable", () => {
    const none = setup();
    offerBatchShare({ count: 0, rawBatchYear: "1978", origin: "https://ajinkyans.com" }, none.deps);
    assert.equal(none.toasts.length, 0);
    const bad = setup();
    offerBatchShare({ count: 1, rawBatchYear: "1978", origin: "javascript:alert(1)" }, bad.deps);
    assert.equal(bad.toasts.length, 0);
  });
});

describe("share boundary", () => {
  const root = join(import.meta.dirname, "..");
  const hook = readUploadHook(root);
  const model = readFileSync(join(root, "view-models/share-batch.ts"), "utf8");
  const lib = readFileSync(join(root, "lib/whatsapp-share.ts"), "utf8");

  it("is wired from the upload finish and counts only clear photographs", () => {
    assert.match(hook, /offerBatchShare\(/);
    assert.match(hook, /outcome\.shareCount/);
    assert.match(hook, /window\.location\.origin/);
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
