import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TAG_EMAIL_STATUS } from "./constants";

// The tag email statuses live once, in constants.ts; the SQL has to repeat them. These tests keep the two in step and
// pin the rule that no tag email goes to a member who has blocked the tagger. Read from the files: no database needed.
const supabase = fileURLToPath(new URL("../../../supabase/", import.meta.url));
const read = (path: string) => readFileSync(join(supabase, path), "utf8").replace(/--.*$/gm, "");
const migrations = readdirSync(join(supabase, "migrations")).filter((name) => name.endsWith(".sql")).sort();

// The body of the last `create or replace function public.<name>` in a piece of SQL, up to its closing $$.
const bodyOf = (sql: string, name: string) => {
  const starts = [...sql.matchAll(new RegExp(`create or replace function (public\\.)?${name}\\(`, "g"))];
  const from = starts.at(-1)?.index;
  if (from === undefined) return "";
  const open = sql.indexOf("$$", from);
  return sql.slice(from, sql.indexOf("$$", open + 2) + 2);
};
const latest = (name: string) =>
  migrations.map((file) => bodyOf(read(`migrations/${file}`), name)).filter((body) => body !== "").at(-1) ?? "";
const fix = "20261219200000_block_tag_email";
const blockedBy = (recipient: string, tagger: string) =>
  new RegExp(`b\\.blocker_id = ${recipient}\\s+and b\\.blocked_id = ${tagger}`);

describe("tag email statuses", () => {
  it("are the four the notifications table allows, in constants.ts", () => {
    expect(Object.values(TAG_EMAIL_STATUS)).toEqual(["pending", "sent", "skipped", "failed"]);
    expect(read("migrations/20261206120000_schema.sql")).toContain(
      `email_status in (${Object.values(TAG_EMAIL_STATUS).map((status) => `'${status}'`).join(", ")})`,
    );
  });
});

describe("no tag email to a member who has blocked the tagger", () => {
  it("the tag notice trigger writes no email to send when the member tagged has blocked the tagger", () => {
    const body = latest("notify_photo_tag");
    expect(body).toMatch(blockedBy("p\\.id", "new\\.created_by"));
    expect(body).toContain(`then '${TAG_EMAIL_STATUS.skipped}' else '${TAG_EMAIL_STATUS.pending}' end`);
  });

  it("the email picker leaves out every member who has blocked the tagger, whenever the block was made", () => {
    expect(latest("tag_email_candidates")).toMatch(blockedBy("n\\.user_id", "n\\.actor_id"));
  });

  it("both stay security definer with an empty search path", () => {
    for (const name of ["notify_photo_tag", "tag_email_candidates"]) {
      expect(latest(name), name).toMatch(/security definer\s+set search_path = ''/);
    }
  });

  it("the rollback restores exactly the bodies the hardening migration wrote", () => {
    const down = read(`rollbacks/${fix}.down.sql`);
    const hardened = read("migrations/20261218230000_harden_definer_search_path.sql");
    for (const name of ["notify_photo_tag", "tag_email_candidates"]) {
      expect(bodyOf(down, name), name).toBe(bodyOf(hardened, name));
    }
  });
});
