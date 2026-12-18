import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const repo = join(root, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const deleteRoute = "app/api/v1/photos/[id]/delete/route.ts";

describe("photo removal boundary", () => {
  it("makes the delete route ask the one removal function, with no table access of its own", () => {
    const route = read(deleteRoute);
    assert.match(route, /import \{ removePhoto \} from "@ajinkyans\/core";/);
    assert.match(route, /await removePhoto\(auth\.client, id\)/);
    assert.doesNotMatch(route, /\.from\(|\.update\(|deleted_at|deleted_by/);
  });

  it("writes deleted_at and deleted_by nowhere in the app: the row rules refuse that write for everyone", () => {
    const writers = appSourceFiles(root).filter((path) => /deleted_by|deleted_at\s*:/.test(readFileSync(path, "utf8")));
    assert.deepEqual(writers, []);
  });

  it("names the database function in one place in the app, the shared caller in core", () => {
    const named = appSourceFiles(root).filter((path) => /remove_photo/.test(readFileSync(path, "utf8")));
    assert.deepEqual(named, []);
    assert.match(readFileSync(join(repo, "packages/core/src/remove-photo.ts"), "utf8"), /rpc\("remove_photo", \{ p_photo_id: photoId \}\)/);
  });

  it("has the function the route calls in the repository's migrations, so the route is never merged without it", () => {
    const sql = readFileSync(join(repo, "supabase/migrations/20261218220000_remove_photo.sql"), "utf8");
    assert.match(sql, /create or replace function public\.remove_photo\(p_photo_id uuid\)/);
    assert.match(sql, /grant execute on function public\.remove_photo\(uuid\) to authenticated;/);
  });
});
