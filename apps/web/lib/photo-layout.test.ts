import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DEFAULT_PHOTO_LAYOUT, PHOTO_LAYOUTS, PHOTO_LAYOUT_COOKIE, PHOTO_LAYOUT_SECONDS, parsePhotoLayout, savePhotoLayout } from "./photo-layout.ts";

const page = (protocol = "https:") => ({ cookie: "", location: { protocol } });

describe("how photographs are laid out", () => {
  it("is one of two words, Grid first", () => {
    assert.deepEqual(PHOTO_LAYOUTS, ["grid", "single"]);
    assert.equal(DEFAULT_PHOTO_LAYOUT, "grid");
  });

  // A visitor can put anything in a cookie, and the server draws the page from it.
  it("takes nothing else from the cookie: any other value is the grid", () => {
    for (const layout of PHOTO_LAYOUTS) assert.equal(parsePhotoLayout(layout), layout);
    for (const value of [undefined, null, "", "Single", " single", "single;", "list", "<script>", "__proto__", 1, ["single"], { single: true }]) {
      assert.equal(parsePhotoLayout(value), "grid", String(value));
    }
  });

  it("is kept in a cookie for the whole site, for a year, that no other site's request carries", () => {
    const at = page();
    savePhotoLayout("single", at);
    assert.deepEqual(at.cookie.split("; "), [`${PHOTO_LAYOUT_COOKIE}=single`, "path=/", `max-age=${PHOTO_LAYOUT_SECONDS}`, "samesite=lax", "secure"]);
    assert.equal(PHOTO_LAYOUT_SECONDS, 365 * 24 * 60 * 60);
  });

  it("leaves nothing behind for the grid, which is what no cookie means", () => {
    const at = page();
    savePhotoLayout("grid", at);
    assert.match(at.cookie, new RegExp(`^${PHOTO_LAYOUT_COOKIE}=; path=/; max-age=0;`));
  });

  it("is not marked secure on a plain address, where the browser would refuse it, as on this computer", () => {
    const at = page("http:");
    savePhotoLayout("single", at);
    assert.doesNotMatch(at.cookie, /secure/);
  });

  it("gives way without a browser", () => {
    assert.doesNotThrow(() => savePhotoLayout("single"));
  });

  it("is the one place that writes a cookie in the browser, and only from its own two words", () => {
    const source = readFileSync(join(import.meta.dirname, "photo-layout.ts"), "utf8");
    assert.equal(source.split(".cookie =").length - 1, 1);
    assert.doesNotMatch(source, /profile|member(?!s)|userId/);
  });
});
