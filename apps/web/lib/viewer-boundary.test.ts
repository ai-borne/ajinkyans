import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const VIEWER_FILES = ["components/archive-lightbox.tsx", "components/viewer-stage.tsx", "components/bottom-tabs.tsx"];

describe("photo viewer and tabs: tokens and words", () => {
  it("name no raw palette colour and no hex value, only role tokens", () => {
    for (const file of VIEWER_FILES) {
      const source = code(read(file));
      assert.doesNotMatch(source, /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:maroon|cream|ink|gold|night|stone|slate|sand|rose|sage|mist)-\d+/, file);
      assert.doesNotMatch(source, /\b(?:bg|text|border|ring)-white\b|\b(?:bg|text|border|ring)-black\b/, file);
      assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, file);
      assert.doesNotMatch(source, /text-sm\b/, file);
    }
  });

  it("take every sentence from the content file", () => {
    for (const file of VIEWER_FILES) {
      const source = code(read(file));
      assert.match(source, /copy\./, file);
      assert.doesNotMatch(source, />\s*[A-Z][a-z]+(?: [a-z]+)*\s*</, `${file} has words typed into the markup`);
    }
  });

  it("does not build an image address; the pictures come in from the Phase 1 image routes", () => {
    for (const file of ["components/archive-lightbox.tsx", "components/viewer-stage.tsx", "view-models/use-lightbox.ts", "view-models/use-photo-lightbox.ts"]) {
      assert.doesNotMatch(code(read(file)), /\/api\/|\/image\/|master/, file);
    }
    const images = read("view-models/photo-images.ts");
    assert.match(images, /photoImagePath\(photo\.id, "display", version, photo\.link\)/);
    assert.match(images, /photoImagePath\(photo\.id, "thumb", version, photo\.link\)/);
    assert.match(read("view-models/use-photo-lightbox.ts"), /imagesFor\(photo\)\.display/);
  });

  it("gives the viewer its colours as tokens", () => {
    const css = read("app/globals.css");
    for (const name of ["viewer", "viewer-raised", "viewer-hover", "viewer-border", "viewer-disabled", "on-viewer", "on-viewer-muted", "viewer-focus"]) {
      assert.match(css, new RegExp(`--color-${name}:`), name);
    }
    assert.match(css, /--spacing-tabs:/);
  });
});

describe("photo viewer: history and browser", () => {
  it("writes only the photograph's id into history, never a URL, name, caption or any other detail", () => {
    const model = code(read("view-models/lightbox.ts"));
    const hook = code(read("view-models/use-lightbox.ts"));
    assert.match(model, /const STATE_KEY = "lightbox"/);
    assert.match(model, /return \{ \[STATE_KEY\]: id \}/);
    const writes = [...model.matchAll(/history\.(?:pushState|replaceState)\(/g)].length;
    const onlyTheId = [...model.matchAll(/history\.(?:pushState|replaceState)\(lightboxHistoryState\(id\), ""\)/g)].length;
    assert.ok(writes > 0);
    assert.equal(onlyTheId, writes, "every history write must carry only lightboxHistoryState(id)");
    assert.doesNotMatch(hook, /pushState|replaceState|location\.|document\.title|sessionStorage|localStorage/);
  });

  it("never hands history a URL, so opening the viewer cannot change the address", () => {
    assert.doesNotMatch(code(read("view-models/lightbox.ts")), /pushState\([^)]*,[^)]*,|replaceState\([^)]*,[^)]*,/);
  });

  it("reads an id out of history only when it is a short plain id", () => {
    assert.match(read("view-models/lightbox.ts"), /ID_SHAPE = \/\^\[A-Za-z0-9_-\]\{1,64\}\$\//);
  });
});
