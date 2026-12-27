import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

// Seven days, in the minutes pnpm counts in.
const ONE_WEEK_IN_MINUTES = 7 * 24 * 60;

// blockExoticSubdeps arrived in this version. An older pnpm ignores it without a word.
const FIRST_PNPM_WITH_EVERY_SETTING = [10, 26, 0];

function setting(name: string): string | undefined {
  return new RegExp(`^${name}:[ \\t]*([^\\s#]+)`, "m").exec(read("pnpm-workspace.yaml"))?.[1];
}

function pinnedPnpm(): string {
  const { packageManager } = JSON.parse(read("package.json")) as { packageManager: string };
  return packageManager.replace(/^pnpm@/, "").replace(/\+.*$/, "");
}

describe("package safety settings", () => {
  it("makes a new version wait a week, so a hacked release is found before it is installed here", () => {
    assert.ok(Number(setting("minimumReleaseAge")) >= ONE_WEEK_IN_MINUTES);
  });

  it("lets no package skip the wait without this test being changed too", () => {
    assert.doesNotMatch(read("pnpm-workspace.yaml"), /^minimumReleaseAgeExclude:/m);
  });

  it("refuses a dependency's own dependency from git or a plain web address", () => {
    assert.equal(setting("blockExoticSubdeps"), "true");
  });

  it("fails the install when a package has an install script nobody reviewed", () => {
    assert.equal(setting("strictDepBuilds"), "true");
  });

  it("uses a pnpm that knows every one of these settings, the same one in CI", () => {
    const version = pinnedPnpm();
    const parts = version.split(".").map(Number);
    const difference = FIRST_PNPM_WITH_EVERY_SETTING.map((part, index) => parts[index] - part).find(Boolean) ?? 0;
    assert.ok(difference >= 0, version);
    assert.match(read(".github/actions/setup/action.yml"), new RegExp(`version: ${version.replaceAll(".", "\\.")}$`, "m"));
  });
});

describe("pnpm-lock.yaml", () => {
  it("holds only registry packages, each with a checksum", () => {
    const resolutions = read("pnpm-lock.yaml").match(/^ {4}resolution: .*$/gm) ?? [];
    assert.ok(resolutions.length > 100, "expected the lockfile's packages");
    assert.deepEqual(resolutions.filter((line) => !/^ {4}resolution: \{integrity: sha512-[^,}]+\}$/.test(line)), []);
  });
});
