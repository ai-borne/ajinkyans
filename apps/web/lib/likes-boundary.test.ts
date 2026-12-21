import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const screens = ["components/like-button.tsx", "components/photo-actions.tsx", "components/photo-page-actions.tsx"];

describe("likes boundary", () => {
  it("writes and reads likes only through the core functions, which send a photograph's id and nothing else", () => {
    const hook = code(read("view-models/use-likes.ts"));
    for (const name of ["likePhoto", "unlikePhoto", "likeViewOf", "withLikeView"]) assert.match(hook, new RegExp(`\\b${name}\\(`), name);
    // Counts come with each card (feed_photos, through photo_like_summary, the one rule), so the hook asks for none.
    assert.doesNotMatch(hook, /fetchLikeSummary|photo_like_summary/);
    // No table or function is named here at all (a Map's own .delete is not a database call, so .from and .rpc are the test).
    assert.doesNotMatch(hook, /\.from\(|\.rpc\(|\.upsert\(|\.insert\(|photo_likes/);
    assert.doesNotMatch(hook, /profile_id|user_id|actor_id|auth\.|getSession/);
  });

  it("keeps the like screens free of the database, and of anything that could say who liked", () => {
    for (const path of screens) {
      const source = code(read(path));
      assert.doesNotMatch(source, /providers-context|createClient|supabase|\.from\(|\.rpc\(/i, path);
      assert.doesNotMatch(source, /profile_id|actor|username|liker|likedBy/i, path);
      assert.doesNotMatch(source, /console\./, path);
    }
  });

  it("names the liker only in the bell, which reads only the member's own notices", () => {
    const list = code(read("components/notification-list.tsx"));
    assert.match(list, /copy\.likes\.notice\(/);
    const notices = code(read("../../packages/core/src/notices.ts"));
    assert.match(notices, /rpc\("notices_page"/);
    // The function runs as the member and lists only their own rows; no argument can ask for anyone else's.
    const sql = readFileSync(join(root, "../../supabase/migrations/20261222120000_one_call_per_screen.sql"), "utf8");
    const fn = sql.slice(sql.indexOf("function public.notices_page("), sql.indexOf("revoke all on function public.notices_page"));
    assert.match(fn, /security invoker/);
    assert.match(fn, /where n\.user_id = \(select auth\.uid\(\)\)/);
    assert.doesNotMatch(fn, /p_user|p_member/);
  });

  it("never lets the family view like or count", () => {
    for (const path of ["components/glance-gallery.tsx", "view-models/use-glance.ts"]) {
      assert.doesNotMatch(code(read(path)), /useLikes|LikeButton|PhotoActions|photo_like/, path);
    }
  });
});
