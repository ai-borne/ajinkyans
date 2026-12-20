import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("share boundary", () => {
  it("has one Share sheet: the old family-link button, its view-model and the replace button are gone", () => {
    for (const gone of [
      "components/family-link.tsx",
      "view-models/use-family-link.ts",
      "components/replace-family-link.tsx",
      "view-models/use-replace-family-link.ts",
      "lib/family-link-request.ts",
    ]) {
      assert.equal(existsSync(join(root, gone)), false, gone);
    }
    assert.doesNotMatch(read("components/archive-browser.tsx"), /FamilyLink|canRotate/);
  });

  it("can no longer make or replace a whole-archive family link: only its reading routes are left", () => {
    assert.equal(existsSync(join(root, "app/api/v1/glance/route.ts")), false);
    assert.equal(existsSync(join(root, "app/api/v1/glance/rotate/route.ts")), false);
    assert.equal(existsSync(join(root, "app/api/v1/glance/photos/route.ts")), true);
    assert.doesNotMatch(code(read("lib/glance-store.ts")), /\.insert\(|\.update\(|rotateGlanceToken|issueGlanceToken\(\{ secret, createdBy: userId/);
  });

  it("asks for family links only through the shares routes, and a photograph only as its screen-size copy", () => {
    assert.match(read("lib/share-link-request.ts"), /"\/api\/v1\/shares"/);
    for (const path of ["lib/share-targets.ts", "view-models/use-share-sheet.ts", "components/share-sheet.tsx", "components/share-button.tsx"]) {
      assert.doesNotMatch(read(path), /\/api\/|replace|rotate|master/, path);
    }
    assert.doesNotMatch(code(read("lib/photo-file.ts")), /"master"|"thumb"/);
  });

  it("keeps logging, school numbers, signed links and raw HTML out of the share code", () => {
    const files = [
      "lib/share-targets.ts",
      "lib/native-share.ts",
      "lib/share-link-request.ts",
      "lib/photo-file.ts",
      "lib/share-post.ts",
      "lib/share-entry.ts",
      "view-models/use-share-sheet.ts",
      "view-models/use-share-links.ts",
      "view-models/use-shared.ts",
      "components/share-sheet.tsx",
      "components/share-button.tsx",
      "components/share-links-list.tsx",
      "components/shared-gallery.tsx",
      "app/s/[token]/route.ts",
      "app/shared/page.tsx",
      "app/api/v1/shares/route.ts",
      "app/api/v1/shares/[id]/revoke/route.ts",
      "app/api/v1/shared/photos/route.ts",
    ];
    for (const path of files) {
      const source = code(read(path));
      assert.doesNotMatch(source, /console\./, path);
      assert.doesNotMatch(source, /school_number|schoolNumber|signed|X-Amz|dangerouslySetInnerHTML|innerHTML/i, path);
    }
  });

  it("never sends a token or a hash back in a list, and never puts the token in a page address after the first redirect", () => {
    assert.doesNotMatch(code(read("app/api/v1/shares/route.ts")), /token_hash|hash:/);
    const entry = code(read("app/s/[token]/route.ts"));
    assert.match(entry, /new URL\("\/shared", url\.origin\)/);
    assert.doesNotMatch(entry, /searchParams\.set\("token"|\$\{token\}/);
  });

  it("checks every link before it is shared or copied", () => {
    const native = code(read("lib/native-share.ts"));
    assert.equal((native.match(/shareableUrl\(/g) ?? []).length >= 4, true);
  });
});
