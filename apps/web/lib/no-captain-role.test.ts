import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { describe, it } from "node:test";
import { filesUnder } from "./source-files.ts";

// Phase 4 removed the batch captain role. This guard keeps it out: no file of the web app or of the shared core may
// name it, except the few that must. Those are the generated enum line in database.ts (the database keeps the value,
// a check stops any profile using it), the PGlite integration tests and their fixtures (which prove a former captain
// has a vouched member's rights and no more), and this guard.
const web = join(import.meta.dirname, "..");
const repo = join(web, "../..");
const core = join(repo, "packages/core/src");
const textFile = (name: string) => /\.(ts|tsx|js|mjs|cjs|json|css|md|html|webmanifest|txt|svg)$/.test(name);
const ignored = new Set(["test-results"]);
const word = /captain/i;

const files = [...filesUnder(web, textFile), ...filesUnder(core, textFile)].filter(
  (path) => !relative(web, path).split("/").some((part) => ignored.has(part)),
);
const read = (path: string) => readFileSync(path, "utf8");
const isIntegrationTest = (path: string) => path.startsWith(core) && path.endsWith(".integration.test.ts");
// Helpers that only the PGlite integration tests import: the database fixtures and the definer-function harness.
const isFixture = (path: string) => path.startsWith(core) && /(-fixture|^definer-(guard|harness|scenario-kit|scenarios-\w+))\.ts$/.test(basename(path));
const thisGuard = join(import.meta.dirname, "no-captain-role.test.ts");
const enumFile = join(core, "database.ts");

describe("the batch captain role is gone", () => {
  it("is named by no file of the web app or the core, beyond the database tests, their fixtures and the enum line", () => {
    const named = files
      .filter((path) => path !== thisGuard && path !== enumFile && !isIntegrationTest(path) && !isFixture(path))
      .filter((path) => word.test(read(path)))
      .map((path) => relative(repo, path));
    assert.deepEqual(named, []);
  });

  it("is named in database.ts on one line only: the list that mirrors the database enum", () => {
    const lines = read(enumFile).split("\n").filter((line) => word.test(line));
    assert.deepEqual(lines, [`export const profileRoles = ["alumnus", "captain", "admin"] as const;`]);
  });

  it("lets only the integration tests use the fixtures, so a fixture's wording can never reach the app", () => {
    const fixtures = files.filter(isFixture).map((path) => basename(path, ".ts"));
    assert.ok(fixtures.length >= 3);
    const users = files.filter((path) => !isIntegrationTest(path) && !isFixture(path));
    for (const path of users) {
      for (const name of fixtures) assert.doesNotMatch(read(path), new RegExp(`["/]${name}["']`), `${relative(repo, path)} imports ${name}`);
    }
  });

  it("leaves no captain page, route, view-model, component or copy file behind", () => {
    const gone = ["app/(member)/admin", "app/api/v1/captains", "view-models/use-admin.ts", "components/admin-panel.tsx", "content/copy/admin.ts"];
    for (const path of gone) assert.equal(files.some((file) => relative(web, file).startsWith(path)), false, path);
  });

  it("keeps the allow route on the one release rule, with no update or setting of its own", () => {
    const route = read(join(web, "app/api/v1/photos/[id]/allow/route.ts"));
    assert.match(route, /releaseHeldPhoto\(\{ client: auth\.client, userId: auth\.userId, photoId: id \}\)/);
    assert.doesNotMatch(route, /\.update\(|moderation_status/);
    assert.match(read(join(web, "lib/release-held.ts")), /isAdmin\(/);
  });

  it("reads the role through isAdmin alone: review, release, removal and Settings never compare the role themselves", () => {
    for (const file of ["lib/member-route.ts", "lib/settings-sections.ts", "lib/release-held.ts", "lib/photo-access.ts"]) {
      const source = read(join(web, file));
      assert.match(source, /isAdmin\(/, file);
      assert.doesNotMatch(source, /role === "/, file);
    }
  });

  it("leaves the AI photo check alone: it knows nothing of roles or reviewers, and the worker has no review setting", () => {
    for (const file of ["app/api/v1/uploads/route.ts", "lib/upload-photo.ts", "lib/moderate-photo.ts", "lib/mark-moderation.ts"]) {
      assert.doesNotMatch(read(join(web, file)), /isAdmin|reviewPath|\.role\b/, file);
    }
    assert.doesNotMatch(read(join(web, "cloudflare-workers.d.ts")), /REVIEW/);
    assert.doesNotMatch(read(join(web, ".dev.vars.example")), /REVIEW/);
  });
});
