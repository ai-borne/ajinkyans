import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("captain review boundary", () => {
  it("reads the setting through the one reader, and hands each screen its answer", () => {
    assert.match(read("lib/env.ts"), /export function captainReviewOn\(/);
    assert.match(read("app/layout.tsx"), /captainReview=\{captainReviewOn\(\)\}/);
    assert.match(read("app/review/page.tsx"), /reviewPath\(viewer\.profile!\.role, captainReviewOn\(\)\)/);
    assert.match(read("app/review/page.tsx"), /copy\.review\.lede\(captainReviewOn\(\)\)/);
    assert.match(read("app/upload/page.tsx"), /captainReview=\{captainReviewOn\(\)\}/);
    assert.match(read("app/photo/[id]/page.tsx"), /captainReview=\{captainReviewOn\(\)\}/);
  });

  it("makes the allow route ask the one rule, with no update of its own", () => {
    const route = read("app/api/v1/photos/[id]/allow/route.ts");
    assert.match(route, /releaseHeldPhoto\(\{[^}]*captainReview: captainReviewOn\(\)/);
    assert.doesNotMatch(route, /\.update\(|moderation_status/);
    assert.match(route, /authedClient\(request\)/);
  });

  it("keeps the rule in one place, so the page, the menu and the route cannot disagree", () => {
    const rule = read("lib/captain-review.ts");
    assert.match(rule, /export function canReleaseHeld\(/);
    for (const file of ["lib/member-route.ts", "lib/member-nav.ts", "lib/release-held.ts"]) {
      assert.match(read(file), /canReleaseHeld\(/, file);
    }
    for (const file of ["lib/member-route.ts", "lib/member-nav.ts"]) {
      assert.doesNotMatch(read(file), /role === "captain"/, file);
    }
  });

  it("leaves the AI photo check alone: it does not know about the setting and still fails closed", () => {
    const route = read("app/api/v1/uploads/route.ts");
    assert.match(route, /await moderateStoredPhoto\(\{/);
    assert.match(route, /scorer: clefScorer\(env\.AI\)/);
    for (const file of ["app/api/v1/uploads/route.ts", "lib/moderate-photo.ts", "lib/mark-moderation.ts", "../../packages/core/src/moderation.ts"]) {
      assert.doesNotMatch(read(file), /captain|CAPTAIN_REVIEW|captainReview/i, file);
    }
  });

  it("changes no database rule: the setting is read by the app, not by a policy", () => {
    const later = readdirSync(join(root, "../../supabase/migrations")).filter((name) => name > "20261218180000_photo_versions.sql");
    for (const name of later) assert.doesNotMatch(readFileSync(join(root, "../../supabase/migrations", name), "utf8"), /captain_review|CAPTAIN_REVIEW/i, name);
  });
});
