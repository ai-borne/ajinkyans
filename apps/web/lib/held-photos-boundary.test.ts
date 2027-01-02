import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

// Phase 5's Feed function asks the one read rule about each row, exactly as search_photos does. It may call the rule,
// once and with the row's own columns, but never redefine it or touch a row rule.
const readRuleCall = "public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)";
function assertOnlyCallsReadRule(sql: string, name: string) {
  assert.doesNotMatch(sql, /function public\.can_read_photo|photos_select|create policy|alter policy|drop policy/i, name);
  assert.equal(sql.split(readRuleCall).length - 1, 1, name);
  assert.doesNotMatch(sql.replace(readRuleCall, ""), /can_read_photo|moderation_status/i, name);
}

// Phase 6's likes ask the same rule twice (the like rule and the summary), with the row's own columns, and narrow likes
// to clear photographs. Every row rule it writes is on photo_likes; it never redefines the read rule or a photos rule.
function assertLikesOnlyAskReadRule(sql: string, name: string) {
  assert.doesNotMatch(sql, /function public\.can_read_photo|photos_select|on public\.photos\b/i, name);
  const rules = [...sql.matchAll(/(?:create|alter|drop) policy (?:if exists )?\w+ on ([\w.]+)/gi)].map((match) => match[1]);
  assert.ok(rules.length > 0, name);
  assert.deepEqual([...new Set(rules)], ["public.photo_likes"], name);
  assert.equal(sql.split(readRuleCall).length - 1, 2, name);
  const rest = sql.split(readRuleCall).join("");
  assert.doesNotMatch(rest, /can_read_photo/i, name);
  assert.deepEqual(rest.match(/[\w.]*moderation_status[^\n]*/gi), ["p.moderation_status = 'clear'"], name);
}

// Phase 8 narrows the read rule once more: Phase 4's rule, and not uploaded by someone the caller has blocked. Its own row
// rules sit on its new tables and the notices rule. It sets a photograph held when reports hold it, and clear again only
// in the admin-only resolve function, and only for a photograph the reports held.
function assertReportsOnlyNarrow(sql: string, name: string) {
  const start = sql.indexOf("create or replace function public.can_read_photo(");
  assert.notEqual(start, -1, name);
  const rule = sql.slice(sql.indexOf("as $$", start), sql.indexOf("$$;", sql.indexOf("as $$", start) + 5));
  assert.match(rule, /p_status = 'clear'\s+or p_uploader = \(select auth\.uid\(\)\)\s+or \(select public\.is_admin\(\)\)\s+\)/, name);
  assert.match(rule, /and not exists \(\s*select 1 from public\.member_blocks b\s+where b\.blocker_id = \(select auth\.uid\(\)\) and b\.blocked_id = p_uploader\s*\)/, name);
  assert.equal(rule.match(/\bor\b/g)?.length, 2, name);
  assert.equal(sql.split("create or replace function public.can_read_photo(").length - 1, 1, name);
  assert.doesNotMatch(sql, /photos_select|on public\.photos\b/i, name);
  const rules = [...sql.matchAll(/(?:create|alter|drop) policy (?:if exists )?\w+ on ([\w.]+)/gi)].map((match) => match[1]);
  assert.deepEqual([...new Set(rules)].sort(), ["public.member_blocks", "public.notifications", "public.photo_report_holds", "public.photo_reports"], name);
  const writes = [...sql.matchAll(/set moderation_status = '(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual(writes.sort(), ["clear", "quarantined"], name);
  const resolve = sql.slice(sql.indexOf("function public.resolve_photo_report("));
  const release = resolve.indexOf("set moderation_status = 'clear'");
  assert.ok(resolve.indexOf("public.is_admin()") > -1 && resolve.indexOf("public.is_admin()") < release, name);
  assert.match(resolve.slice(0, release), /photo_report_holds/, name);
}

// Phase 10's share links are read by the server for family visitors, who have no session, so they never ask the members'
// read rule. They list a photograph only while it is clear and not removed, and write no row rule and no status.
function assertSharesOnlyClear(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|alter policy|drop policy|set moderation_status/i, name);
  assert.deepEqual(sql.match(/[\w.]*moderation_status[^\n]*/gi), ["p.moderation_status = 'clear'"], name);
  assert.match(sql, /where p\.deleted_at is null\s+and p\.moderation_status = 'clear'/, name);
}

// Phase 11 (link expiry) rewrites the two family lists: each still shows clear photographs only, and nothing else.
function assertExpiryOnlyClear(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|alter policy|drop policy|set moderation_status/i, name);
  assert.deepEqual(sql.match(/[\w.]*moderation_status[^\n]*/gi), ["p.moderation_status = 'clear';", "p.moderation_status = 'clear'"], name);
}

// Phase 19b's record of admin actions notes a release after it has happened: it reads the status, and changes no photograph and no rule but
// its own table's.
function assertRecordOnlyWatches(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|alter policy|update public\.(photos|posts)|(alter|on) table public\.(photos|posts)\b/i, name);
  assert.deepEqual([...sql.matchAll(/create policy (\w+) on ([\w.]+)/gi)].map(([, policy, table]) => `${table} ${policy}`), ["public.admin_actions admin_actions_select"], name);
  assert.match(sql, /create trigger photos_admin_record\s+after update/, name);
}

// Speed fix 5 removes the old links. It rewrites the batch link's list, which still shows clear photographs only, and
// touches no read rule.
function assertRemovalOnlyClear(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|alter policy|drop policy|set moderation_status/i, name);
  assert.deepEqual(sql.match(/[\w.]*moderation_status[^\n]*/gi), ["p.moderation_status = 'clear';"], name);
}

// Phase 20b names tags only on a photograph the member may see, by the one read rule. It changes no photograph and writes no row rule at all.
function assertRemovingTagsOnlyAsksReadRule(sql: string, name: string) {
  assert.doesNotMatch(sql, /function public\.can_read_photo|photos_select|(create|alter|drop) policy|(update|delete from|alter table) public\.photos\b/i, name);
  assert.equal(sql.split(readRuleCall).length - 1, 1, name);
  assert.doesNotMatch(sql.replace(readRuleCall, ""), /can_read_photo|moderation_status/i, name);
}

// The daily limits hand out a photograph's tag emails only once everybody may see it, and touch no rule about photographs.
function assertLimitsOnlyClear(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|(create|alter|drop) policy|(update|delete from|alter table) public\.photos\b/i, name);
  assert.equal(sql.match(/moderation_status/gi)?.length, 1, name);
  assert.match(sql, /if not exists \(select 1 from public\.photos p where p\.id = p_photo_id and p\.moderation_status = 'clear' and p\.deleted_at is null\) then/, name);
}

// The least-privilege migration after Phase 11 only revokes and grants rights. It names moderation_status only in the
// column lists of its grants, so it can change no row rule, function or trigger, and so no one's view of a photograph.
function assertOnlyRights(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|policy|function|trigger|set moderation_status/i, name);
  const statements = sql.split(";").map((statement) => statement.trim()).filter(Boolean);
  assert.ok(statements.length > 0, name);
  for (const statement of statements) assert.match(statement, /^(revoke all on (table|sequence) |grant (select|insert|update) \()/, name);
}

// The cleanup phase's tidy-up only takes rights away on the two server-only tables and the guesses sequence, and drops
// photos_moderate's soft-delete branch, leaving only the release branch. It touches no read rule, so no one's view.
function assertTidyOnlyNarrows(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|drop policy|function|trigger|using/i, name);
  const statements = sql.split(";").map((statement) => statement.replace(/\s+/g, " ").trim()).filter(Boolean);
  const policies = statements.filter((statement) => statement.startsWith("alter policy"));
  assert.deepEqual(policies, ["alter policy photos_moderate on public.photos with check ( moderation_status = 'clear' and deleted_at is null )"], name);
  for (const statement of statements.filter((statement) => !statement.startsWith("alter policy"))) {
    assert.match(statement, /^(revoke all on (table|sequence) public\.(app_flags|glance_guesses|glance_guesses_id_seq) |grant (select|insert|delete)\b.* on table public\.glance_guesses to service_role$)/, name);
  }
}

// Speed fix 2 reads more with the same rules, in fewer calls. feed_photos asks the one read rule once, with the row's own
// columns, and never redefines it or touches a row rule; the review list still shows only photographs that are not clear,
// to admins only. The other functions write no rule and name the status only as a column they hand back.
function assertOneCallOnlyAsksReadRule(sql: string, name: string) {
  assert.doesNotMatch(sql, /function public\.can_read_photo|photos_select|create policy|alter policy|drop policy|set moderation_status/i, name);
  assert.equal(sql.split(readRuleCall).length - 1, 1, name);
  assert.doesNotMatch(sql.replace(readRuleCall, ""), /can_read_photo/i, name);
  assert.deepEqual(sql.match(/[\w.]*moderation_status\s*<>[^\n]*/gi), ["p.moderation_status <> 'clear'"], name);
  const held = sql.slice(sql.indexOf("create function public.held_photos()"), sql.indexOf("revoke all on function public.held_photos()"));
  assert.match(held, /and p\.moderation_status <> 'clear'\s+and \(select public\.is_vouched\(\)\)\s+and \(select public\.is_admin\(\)\)/, name);
}

// Posts (Phase 8b). A post is seen when the one read rule shows one of its photographs, or it is the member's own; a family link's posts hold
// clear photographs only. It asks the rule and never redefines it, and touches no row rule of the photographs themselves.
function assertPostsOnlyAskReadRule(sql: string, name: string) {
  assert.doesNotMatch(sql, /function public\.can_read_photo|photos_select|alter policy|set moderation_status/i, name);
  assert.deepEqual(sql.match(/create policy \w+/gi), ["create policy posts_select"], name);
  assert.ok(sql.split("can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)").length > 1, name);
  assert.equal(sql.match(/can_read_photo/gi)!.length, sql.split("can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)").length - 1, name);
  const family = sql.slice(sql.indexOf("function public.shared_posts("), sql.indexOf("revoke all on function public.shared_posts("));
  assert.equal(family.match(/p\.deleted_at is null and p\.moderation_status = 'clear'/g)?.length, 2, name);
}

// Phase 19b's reading pace narrows who reads the members' rows and the tags, and touches no rule about photographs. The review list is
// written again with a limit, and still shows only photographs that are not clear, to admins only.
function assertPaceOnlyNarrows(sql: string, name: string) {
  assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|drop policy|set moderation_status/i, name);
  assert.deepEqual([...sql.matchAll(/alter policy (\w+) on public\.\w+\s+using \((\w+) = \(select auth\.uid\(\)\) or \(select public\.may_read_members\(\)\)\);/g)].map(([, policy]) => policy), ["profiles_select", "photo_tags_select"], name);
  assert.equal(sql.match(/alter policy/gi)?.length, 2, name);
  assert.match(sql, /and p\.moderation_status <> 'clear'\s+and \(select public\.is_vouched\(\)\)\s+and \(select public\.is_admin\(\)\)\s+order by p\.created_at asc, p\.id asc\s+limit 100;/, name);
}

// Phase 19c shows a tag as its number while no member has it. The two lists are the ones posts and the reading pace left, word for
// word, but for whose tags are kept and what a tag is called.
function assertTagNumbersOnlyNameTags(sql: string, name: string) {
  const posts = readFileSync(join(root, "../../supabase/migrations/20261224120000_posts.sql"), "utf8").replace(/--.*$/gm, "");
  const list = (text: string, fn: string) => {
    const start = text.indexOf(`create or replace function public.${fn}(`);
    return text.slice(start, text.indexOf("$$;", start) + 3);
  };
  const was = (fn: string) =>
    list(posts, fn)
      .replace("\nstable\n", "\nvolatile\n")
      .replaceAll("tagged.username", "coalesce(tagged.username, t.school_number)")
      .replace("join public.profiles tagged", "left join public.profiles tagged");
  assert.equal(sql.trim(), `${was("feed_posts")}\n\n${was("feed_photos")}`, name);
}

describe("held photographs boundary", () => {
  it("relies on the database rule that already lets an uploader read their own held photograph", () => {
    const sql = readFileSync(join(root, "../../supabase/migrations/20261209120000_moderation.sql"), "utf8");
    const predicate = sql.slice(sql.indexOf("create function can_read_photo"), sql.indexOf("alter table photos enable row level security"));
    assert.match(predicate, /p_status = 'clear'\s+or p_uploader = \(select auth\.uid\(\)\)/);
    assert.match(sql, /and can_read_photo\(p\.uploader_id, p\.batch_year, uploader\.passout_year, p\.moderation_status, p\.deleted_at\)/);
  });

  it("changes no visibility rule after the photo versions, except Phases 4 and 8, which only narrow it, Phases 10 and 11 list clear only, posts ask the one rule, the rights migration only grants, and the tidy-up only narrows", () => {
    const later = readdirSync(join(root, "../../supabase/migrations")).filter((name) => name > "20261218180000_photo_versions.sql");
    // Phase 4's migration, named by its timestamp: the retired-role guard in lib keeps that role's name out of the app.
    const narrowing = later.find((name) => name.startsWith("20261219120000_")) ?? "";
    assert.notEqual(narrowing, "");
    assert.ok(later.some((name) => name.startsWith("20261219180000_")), "Phase 8's reports and blocks migration");
    assert.ok(later.some((name) => name.startsWith("20261220120000_")), "Phase 10's share links migration");
    assert.ok(later.some((name) => name.startsWith("20261220140000_")), "Phase 11's link expiry migration");
    assert.ok(later.some((name) => name.startsWith("20261220180000_")), "the base table rights migration");
    assert.ok(later.some((name) => name.startsWith("20261221180000_")), "the cleanup phase's tidy-up");
    assert.ok(later.some((name) => name.startsWith("20261222120000_")), "speed fix 2's one call per screen");
    for (const name of later) {
      const sql = readFileSync(join(root, "../../supabase/migrations", name), "utf8").replace(/--.*$/gm, "");
      if (name === narrowing) continue;
      // The release guard watches the status on update, so it names the column. It must still change no read rule.
      // The hardening migration rewrites function bodies only; glance_photos names the column to keep showing clear photographs only.
      if (name.startsWith("20261218200000_") || name.includes("harden_definer_search_path")) assert.doesNotMatch(sql, /can_read_photo|photos_select|create policy|alter policy|drop policy/i, name);
      else if (name.startsWith("20261219140000_")) assertOnlyCallsReadRule(sql, name);
      else if (name.startsWith("20261219160000_")) assertLikesOnlyAskReadRule(sql, name);
      else if (name.startsWith("20261219180000_")) assertReportsOnlyNarrow(sql, name);
      else if (name.startsWith("20261220120000_")) assertSharesOnlyClear(sql, name);
      else if (name.startsWith("20261220140000_")) assertExpiryOnlyClear(sql, name);
      else if (name.startsWith("20261220180000_")) assertOnlyRights(sql, name);
      else if (name.startsWith("20261221180000_")) assertTidyOnlyNarrows(sql, name);
      else if (name.startsWith("20261222120000_")) assertOneCallOnlyAsksReadRule(sql, name);
      else if (name.startsWith("20261224090000_")) assertRemovalOnlyClear(sql, name);
      else if (name.startsWith("20261224120000_")) assertPostsOnlyAskReadRule(sql, name);
      else if (name.startsWith("20261230140000_")) assertRecordOnlyWatches(sql, name);
      else if (name.startsWith("20270102140000_")) assertPaceOnlyNarrows(sql, name);
      else if (name.startsWith("20270103120000_")) assertTagNumbersOnlyNameTags(sql, name);
      else if (name.startsWith("20270104120000_")) assertRemovingTagsOnlyAsksReadRule(sql, name);
      else if (name.startsWith("20270105120000_")) assertLimitsOnlyClear(sql, name);
      else assert.doesNotMatch(sql, /can_read_photo|photos_select|moderation_status/i, name);
    }
    // The one read rule after Phase 4: clear, or the caller's own, or the caller is an admin. Nothing else lets a row through.
    // Phase 4's PGlite integration tests in packages/core prove it on the real migrations.
    const sql = readFileSync(join(root, "../../supabase/migrations", narrowing), "utf8");
    const start = sql.indexOf("create or replace function public.can_read_photo(");
    const rule = sql.slice(sql.indexOf("as $$", start), sql.indexOf("revoke all on function public.can_read_photo"));
    assert.match(rule, /p_status = 'clear'\s+or p_uploader = \(select auth\.uid\(\)\)\s+or \(select public\.is_admin\(\)\)\s+\);/);
    assert.equal(rule.match(/\bor\b/g)?.length, 2);
  });

  it("marks held photographs on the photo page from the one shared rule", () => {
    const page = read("app/(member)/photo/[id]/page.tsx");
    // Worked out once from the card, whose held flag is made by the shared rule (isHeldStatus, in photo-versions.ts), then
    // used by the review note and the action row (which hides itself).
    assert.match(page, /const held = photo\.held === true;/);
    assert.match(page, /<PhotoReviewNote\s+held=\{held\}/);
    assert.match(page, /<PhotoPageActions[^>]*\sheld=\{held\}/);
    assert.match(read("../../packages/core/src/photo-versions.ts"), /held: isHeldStatus\(row\.moderation_status\)/);
    assert.match(read("../../packages/core/src/feed-card.ts"), /factsFromRow\(\{ updated_at, width, height, moderation_status \}\)/);
  });

  it("never marks a photograph held from a guess: the badge needs held to be exactly true", () => {
    assert.match(read("view-models/archive-tiles.ts"), /held: post\.held === true/);
    assert.match(read("view-models/post-card.ts"), /held: photo\.held === true/);
    assert.match(read("../../packages/core/src/feed-post.ts"), /held: row\.held === true/);
    assert.match(read("view-models/photo-details.ts"), /held: photo\.held === true/);
  });
});
