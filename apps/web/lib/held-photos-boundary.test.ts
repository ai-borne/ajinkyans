import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("held photographs boundary", () => {
  it("relies on the database rule that already lets an uploader read their own held photograph", () => {
    const sql = readFileSync(join(root, "../../supabase/migrations/20261209120000_moderation.sql"), "utf8");
    const predicate = sql.slice(sql.indexOf("create function can_read_photo"), sql.indexOf("alter table photos enable row level security"));
    assert.match(predicate, /p_status = 'clear'\s+or p_uploader = \(select auth\.uid\(\)\)/);
    assert.match(sql, /and can_read_photo\(p\.uploader_id, p\.batch_year, uploader\.passout_year, p\.moderation_status, p\.deleted_at\)/);
  });

  it("changes no visibility rule: no migration after the photo versions touches who can read a photograph", () => {
    const later = readdirSync(join(root, "../../supabase/migrations")).filter((name) => name > "20261218180000_photo_versions.sql");
    for (const name of later) {
      const sql = readFileSync(join(root, "../../supabase/migrations", name), "utf8").replace(/--.*$/gm, "");
      // The captain review guard watches the status on update, so it names the column. It must still change no read rule.
      // The hardening migration rewrites function bodies only; glance_photos names the column to keep showing clear photographs only.
      if (name.includes("captain_review") || name.includes("harden_definer_search_path")) assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|alter policy|drop policy/i, name);
      else assert.doesNotMatch(sql, /can_read_photo|photos_select|moderation_status/i, name);
    }
  });

  it("marks held photographs on the photo page from the one shared rule", () => {
    const page = read("app/(member)/photo/[id]/page.tsx");
    assert.match(page, /<PhotoReviewNote\s+held=\{isHeldStatus\(photo\.moderation_status\) === true\}/);
    assert.match(page, /from "@ajinkyans\/core"/);
  });

  it("never marks a photograph held from a guess: the badge needs held to be exactly true", () => {
    assert.match(read("view-models/archive-tiles.ts"), /held: photo\.held === true/);
    assert.match(read("view-models/photo-details.ts"), /held: photo\.held === true/);
  });
});
