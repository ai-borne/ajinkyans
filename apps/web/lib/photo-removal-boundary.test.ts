import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const repo = join(root, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const routes = [
  { path: "app/api/v1/photos/[id]/delete/route.ts", post: "export const POST = removalRoute(removePhoto, apiErrors.cannotRemove);" },
  { path: "app/api/v1/posts/[id]/delete/route.ts", post: "export const POST = removalRoute(removePost, apiErrors.cannotRemovePost);" },
];

describe("photo and post removal boundary", () => {
  it("makes each delete route ask its one removal function, with no table access of its own", () => {
    for (const { path, post } of routes) assert.ok(read(path).includes(post), path);
    const shared = read("lib/removal-route.ts");
    assert.match(shared, /await remove\(auth\.client, id\)/);
    for (const source of [shared, ...routes.map(({ path }) => read(path))]) assert.doesNotMatch(source, /\.from\(|\.update\(|deleted_at|deleted_by/);
  });

  it("writes deleted_at and deleted_by nowhere in the app: the row rules refuse that write for everyone", () => {
    const writers = appSourceFiles(root).filter((path) => /deleted_by|deleted_at\s*:/.test(readFileSync(path, "utf8")));
    assert.deepEqual(writers, []);
  });

  it("names the database functions in one place in the app, the shared caller in core", () => {
    const named = appSourceFiles(root).filter((path) => /remove_(photo|post)/.test(readFileSync(path, "utf8")));
    assert.deepEqual(named, []);
    assert.match(readFileSync(join(repo, "packages/core/src/remove-photo.ts"), "utf8"), /rpc\("remove_photo", \{ p_photo_id: photoId \}\)/);
    assert.match(readFileSync(join(repo, "packages/core/src/remove-photo.ts"), "utf8"), /rpc\("remove_post", \{ p_post_id: postId \}\)/);
  });

  it("has the functions the routes call in the repository's migrations, so neither is ever merged without it", () => {
    const sql = readFileSync(join(repo, "supabase/migrations/20261218220000_remove_photo.sql"), "utf8");
    assert.match(sql, /create or replace function public\.remove_photo\(p_photo_id uuid\)/);
    assert.match(sql, /grant execute on function public\.remove_photo\(uuid\) to authenticated;/);
    const posts = readFileSync(join(repo, "supabase/migrations/20261224120000_posts.sql"), "utf8");
    assert.match(posts, /create or replace function public\.remove_post\(p_post_id uuid\)/);
    assert.match(posts, /grant execute on function[^;]*public\.remove_post\(uuid\)[^;]*to authenticated;/);
  });
});
