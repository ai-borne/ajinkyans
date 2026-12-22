import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const web = join(import.meta.dirname, "..");
const config = readFileSync(join(web, "vite.config.ts"), "utf8");
const core = JSON.parse(readFileSync(join(web, "../../packages/core/package.json"), "utf8")) as { dependencies: Record<string, string> };

// Vite does not look inside packages/core for packages to prepare. One it meets while a page is rendering makes it reload
// the server mid-page: the first /upload after a fresh install answered 500 with "An undefined error was thrown".
describe("the development server", () => {
  it("prepares the packages the shared code reads with before the first page, on both server sides", () => {
    for (const name of ["exifr", "zod"]) {
      assert.ok(core.dependencies[name], `${name} is no longer used by packages/core: take it out of vite.config.ts too`);
      assert.ok(config.includes(`"@ajinkyans/core > ${name}"`), name);
    }
    assert.match(config, /rsc: sharedPackages/);
    assert.match(config, /ssr: sharedPackages/);
  });
});
