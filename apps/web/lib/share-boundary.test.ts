import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("share boundary", () => {
  it("has one Share sheet: the old family-link button and its view-model are gone", () => {
    assert.equal(existsSync(join(root, "components/family-link.tsx")), false);
    assert.equal(existsSync(join(root, "view-models/use-family-link.ts")), false);
    assert.doesNotMatch(read("components/archive-browser.tsx"), /FamilyLink|canRotate/);
  });

  it("asks for the family link only through the existing routes, and replaces it only from Settings", () => {
    const request = read("lib/family-link-request.ts");
    assert.match(request, /"\/api\/v1\/glance"/);
    assert.match(request, /"\/api\/v1\/glance\/rotate"/);
    for (const path of ["lib/share-targets.ts", "view-models/use-share-sheet.ts", "components/share-sheet.tsx", "components/share-button.tsx"]) {
      assert.doesNotMatch(read(path), /\/api\/|replace|rotate/, path);
    }
    assert.match(read("view-models/use-replace-family-link.ts"), /"replace"/);
    // The server still refuses anyone but an admin.
    assert.match(read("app/api/v1/glance/rotate/route.ts"), /if \(!isAdmin\(prepared\.role\)\) return json\(\{ error: apiErrors\.forbidden \}, 403\)/);
  });

  it("keeps logging, image addresses, school numbers and signed links out of the share code", () => {
    const files = [
      "lib/share-targets.ts",
      "lib/native-share.ts",
      "lib/family-link-request.ts",
      "view-models/use-share-sheet.ts",
      "view-models/use-replace-family-link.ts",
      "components/share-sheet.tsx",
      "components/share-button.tsx",
      "components/replace-family-link.tsx",
    ];
    for (const path of files) {
      const source = code(read(path));
      assert.doesNotMatch(source, /console\./, path);
      assert.doesNotMatch(source, /school_number|schoolNumber|\/image\/|signed|X-Amz|dangerouslySetInnerHTML|innerHTML/i, path);
    }
  });

  it("checks every link before it is shared or copied", () => {
    const native = code(read("lib/native-share.ts"));
    assert.match(native, /shareableUrl\(/);
    assert.equal((native.match(/shareableUrl\(/g) ?? []).length >= 3, true);
  });
});
