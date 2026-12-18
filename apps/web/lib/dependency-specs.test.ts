import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { findDistTagSpecs, isDistTagSpec } from "./dependency-specs.ts";

describe("isDistTagSpec", () => {
  it("flags registry dist-tags such as beta, latest, next and rc", () => {
    for (const spec of ["beta", "latest", "next", "rc", "canary", "latest-1", "Beta"]) {
      assert.equal(isDistTagSpec(spec), true, spec);
    }
  });

  it("flags a dist-tag hidden behind an npm: alias", () => {
    assert.equal(isDistTagSpec("npm:react@latest"), true);
    assert.equal(isDistTagSpec("npm:@scope/pkg@beta"), true);
  });

  it("allows exact versions, ranges and prereleases", () => {
    for (const spec of ["1.2.3", "^1.2.3", "~1.2", ">=1 <2", "2.0.0-rc.9", "^19.0.0 || ^20.0.0", "1.x", "*"]) {
      assert.equal(isDistTagSpec(spec), false, spec);
    }
  });

  it("allows workspace links, aliases with versions, git, file and url specs", () => {
    for (const spec of [
      "workspace:*",
      "npm:react@19.3.1",
      "npm:@scope/pkg@^1.0.0",
      "file:../local",
      "link:../local",
      "github:owner/repo#v1.0.0",
      "git+https://example.com/repo.git#semver:^1",
      "https://example.com/pkg.tgz",
    ]) {
      assert.equal(isDistTagSpec(spec), false, spec);
    }
  });
});

describe("findDistTagSpecs", () => {
  it("reports each dist-tag spec with its section and package name", () => {
    const found = findDistTagSpecs({
      dependencies: { react: "latest", clsx: "^2.1.1" },
      devDependencies: { "@cloudflare/vite-plugin": "beta" },
      optionalDependencies: { fsevents: "next" },
      peerDependencies: { vite: "^8.0.0", cf: "latest" },
      pnpm: { overrides: { zod: "latest", ws: "8.23.3" } },
    });
    assert.deepEqual(found, [
      "dependencies: react@latest",
      "devDependencies: @cloudflare/vite-plugin@beta",
      "optionalDependencies: fsevents@next",
      "peerDependencies: cf@latest",
      "pnpm.overrides: zod@latest",
    ]);
  });

  it("returns nothing for a manifest with no dependency sections", () => {
    assert.deepEqual(findDistTagSpecs({ name: "empty" }), []);
  });

  it("ignores sections that are not plain objects of strings", () => {
    assert.deepEqual(findDistTagSpecs({ dependencies: null, devDependencies: "beta" }), []);
  });
});

describe("every tracked package.json", () => {
  it("pins exact versions or ranges, never a dist-tag like beta or latest", () => {
    const root = join(import.meta.dirname, "../../..");
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0");
    const manifests = tracked.filter((path) => path === "package.json" || path.endsWith("/package.json"));
    assert.ok(manifests.length >= 3, "expected the root, apps/web and packages/core manifests");
    const offenders = manifests.flatMap((path) =>
      findDistTagSpecs(JSON.parse(readFileSync(join(root, path), "utf8")) as Record<string, unknown>).map(
        (spec) => `${path} ${spec}`,
      ),
    );
    assert.deepEqual(offenders, [], `dist-tag specs found:\n${offenders.join("\n")}`);
  });
});
