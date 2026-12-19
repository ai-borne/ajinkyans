import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const migrations = join(root, "../../supabase/migrations");

describe("captain review boundary", () => {
  it("reads the setting once per request, from the database, and hands each screen the viewer's answer", () => {
    const viewer = read("lib/viewer.ts");
    assert.match(viewer, /fetchCaptainReview\(supabase\)/);
    assert.match(viewer, /captainReview: boolean;/);
    assert.match(read("app/(member)/settings/page.tsx"), /captainReview: viewer\.captainReview/);
    assert.match(read("app/(member)/review/page.tsx"), /reviewPath\(viewer\.profile!\.role, viewer\.captainReview\)/);
    assert.match(read("app/(member)/review/page.tsx"), /copy\.review\.lede\(viewer\.captainReview\)/);
    assert.match(read("app/(member)/me/page.tsx"), /captainReview=\{viewer\.captainReview\}/);
    assert.match(read("app/(member)/photo/[id]/page.tsx"), /captainReview=\{viewer\.captainReview\}/);
  });

  it("makes the allow route ask the one rule, which reads the setting itself, with no update of its own", () => {
    const route = read("app/api/v1/photos/[id]/allow/route.ts");
    assert.match(route, /releaseHeldPhoto\(\{ client: auth\.client, userId: auth\.userId, photoId: id \}\)/);
    assert.doesNotMatch(route, /\.update\(|moderation_status|captainReview|captain_review/);
    assert.match(read("lib/release-held.ts"), /fetchCaptainReview\(input\.client\)/);
  });

  it("keeps the rule in one place, so the page, Settings and the route cannot disagree", () => {
    assert.match(read("lib/captain-review.ts"), /export function canReleaseHeld\(/);
    for (const file of ["lib/member-route.ts", "lib/settings-sections.ts", "lib/release-held.ts"]) {
      assert.match(read(file), /canReleaseHeld\(/, file);
    }
    for (const file of ["lib/member-route.ts", "lib/settings-sections.ts", "lib/member-nav.ts"]) {
      assert.doesNotMatch(read(file), /role === "captain"/, file);
    }
  });

  it("names the database function in one place in the app, the shared reader in core", () => {
    const named = appSourceFiles(root).filter((path) => /captain_review/.test(readFileSync(path, "utf8")));
    assert.deepEqual(named, []);
    assert.match(readFileSync(join(root, "../../packages/core/src/captain-review.ts"), "utf8"), /rpc\("captain_review_enabled"\)/);
  });

  it("leaves the AI photo check alone: it does not know about the setting and still fails closed", () => {
    const route = read("app/api/v1/uploads/route.ts");
    assert.match(route, /await moderateStoredPhoto\(\{/);
    assert.match(route, /scorer: clefScorer\(env\.AI\)/);
    for (const file of ["app/api/v1/uploads/route.ts", "lib/moderate-photo.ts", "lib/mark-moderation.ts", "../../packages/core/src/moderation.ts"]) {
      assert.doesNotMatch(read(file), /captain|CAPTAIN_REVIEW|captainReview/i, file);
    }
  });

  it("is backed by one migration, which the app and the database guard both read through the same function", () => {
    const sql = readFileSync(join(migrations, "20261218200000_captain_review.sql"), "utf8");
    assert.match(sql, /create or replace function captain_review_enabled\(\)/);
    assert.match(sql, /not \(select captain_review_enabled\(\)\)/);
    assert.match(sql, /app_flags where key = 'captain_review'/);
  });

  it("changes no row rule but one: after photo_versions, only the remove_photo migration names photos_moderate, once, to re-point its USING part", () => {
    // The database tests in packages/core/src/soft-delete.integration.test.ts hold that the same people can still release the same photographs.
    const reviewFile = "20261218200000_captain_review.sql";
    const removalFile = "20261218220000_remove_photo.sql";
    // The hardening migration rewrites captain_review_enabled() with unchanged behaviour (it names the function, nothing else of the review).
    const hardeningFile = "20261218230000_harden_definer_search_path.sql";
    const code = (name: string) => readFileSync(join(migrations, name), "utf8").replace(/--.*$/gm, "");
    for (const name of readdirSync(migrations).filter((file) => file > "20261218180000_photo_versions.sql")) {
      if (name !== reviewFile && name !== hardeningFile) assert.doesNotMatch(code(name), /captain_review/i, name);
      if (name !== removalFile) assert.doesNotMatch(code(name), /photos_moderate/i, name);
    }
    assert.doesNotMatch(code(hardeningFile), /create policy|alter policy|drop policy|create trigger|drop trigger|photos_guard_release|guard_photo_release/i);
    assert.equal(code(removalFile).match(/photos_moderate/gi)?.length, 1);
    assert.match(code(removalFile), /alter policy photos_moderate on public\.photos\s+using \(/i);
  });
});
