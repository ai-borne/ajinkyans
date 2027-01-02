import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { retiredFunctions } from "./archive-link-removal-fixture";
import { openChainDb } from "./definer-chain-fixture";
import { hardenedFunctions, unsafeDefinersSql } from "./definer-guard";
import { retiredWithTagEmails } from "./daily-limits-fixture";
import { droppedFunctions } from "./former-captain-fixture";
import { retiredWithVouching } from "./phase-19b-fixture";
import { retiredWithCaptions } from "./photo-caption-removal-fixture";

// The guard: after every migration has run, no security definer function may leave its search_path open. A new
// migration that adds one without a safe setting fails here, in CI, before it can be applied.
let db: PGlite;
const unsafe = async () => (await db.query<{ fn: string }>(unsafeDefinersSql)).rows.map((row) => row.fn);

beforeAll(async () => {
  db = await openChainDb();
}, 120_000);
afterAll(async () => {
  await db.close();
});

describe("every security definer function in the migrations", () => {
  it("has an empty search_path, or one that ends in pg_temp", async () => {
    expect(await unsafe()).toEqual([]);
  });

  it("includes the ones this work hardened, so the guard is looking at real functions", async () => {
    const { rows } = await db.query<{ proname: string }>(
      `select proname from pg_proc p where prosecdef and pronamespace = 'public'::regnamespace`,
    );
    const gone: readonly string[] = [...droppedFunctions, ...retiredFunctions, ...retiredWithCaptions, ...retiredWithVouching, ...retiredWithTagEmails];
    const stillThere = hardenedFunctions.filter((name) => !gone.includes(name));
    expect(rows.map((row) => row.proname)).toEqual(expect.arrayContaining([...stillThere, "remove_photo"]));
  });

  it("covers the functions the captain removal replaced: each runs with an empty search_path, and only remove_photo as owner", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[] }>(
      `select proname, prosecdef, proconfig from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('remove_photo', 'can_read_photo', 'guard_photo_release') order by proname`,
    );
    expect(rows).toEqual([
      { proname: "can_read_photo", prosecdef: false, proconfig: ['search_path=""'] },
      { proname: "guard_photo_release", prosecdef: false, proconfig: ['search_path=""'] },
      { proname: "remove_photo", prosecdef: true, proconfig: ['search_path=""'] },
    ]);
    const gone = await db.query(`select proname from pg_proc where proname = any($1)`, [[...droppedFunctions]]);
    expect(gone.rows).toEqual([]);
  });

  it("covers the likes functions: both run as owner with an empty search_path, and members cannot call the trigger", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[]; member: boolean; anon: boolean }>(
      `select proname, prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon
       from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('notify_photo_like', 'photo_like_summary') order by proname`,
    );
    expect(rows).toEqual([
      { proname: "notify_photo_like", prosecdef: true, proconfig: ['search_path=""'], member: false, anon: false },
      { proname: "photo_like_summary", prosecdef: true, proconfig: ['search_path=""'], member: true, anon: false },
    ]);
  });

  it("covers the reports functions: all run as owner with an empty search_path; members may call only resolve, which checks for an admin", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[]; member: boolean; anon: boolean }>(
      `select proname, prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon
       from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('enforce_report_cap', 'note_photo_report', 'resolve_photo_report') order by proname`,
    );
    expect(rows).toEqual([
      { proname: "enforce_report_cap", prosecdef: true, proconfig: ['search_path=""'], member: false, anon: false },
      { proname: "note_photo_report", prosecdef: true, proconfig: ['search_path=""'], member: false, anon: false },
      { proname: "resolve_photo_report", prosecdef: true, proconfig: ['search_path=""'], member: true, anon: false },
    ]);
  });

  it("covers the share link functions: the three the server calls run as owner, for the service role only", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[]; member: boolean; anon: boolean }>(
      `select proname, prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon
       from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('share_link_header', 'share_link_shows', 'shared_posts') order by proname collate "C"`,
    );
    expect(rows).toEqual([
      { proname: "share_link_header", prosecdef: true, proconfig: ['search_path=""'], member: false, anon: false },
      { proname: "share_link_shows", prosecdef: true, proconfig: ['search_path=""'], member: false, anon: false },
      { proname: "shared_posts", prosecdef: true, proconfig: ['search_path=""'], member: false, anon: false },
    ]);
  });

  it("covers the expiry rules (Phase 11): each runs as the caller with an empty search_path, and nobody may call one", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[]; service: boolean }>(
      `select proname, prosecdef, proconfig, has_function_privilege('service_role', oid, 'execute') as service
       from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('refuse_link_extension', 'share_link_new', 'share_link_photos') order by proname collate "C"`,
    );
    expect(rows).toEqual([
      { proname: "refuse_link_extension", prosecdef: false, proconfig: ['search_path=""'], service: false },
      { proname: "share_link_new", prosecdef: false, proconfig: ['search_path=""'], service: false },
      { proname: "share_link_photos", prosecdef: false, proconfig: ['search_path=""'], service: false },
    ]);
  });

  it("covers the public counts (Phase 12): runs as owner with an empty search_path, for visitors and members, not the server", async () => {
    const { rows } = await db.query<{ prosecdef: boolean; proconfig: string[]; anon: boolean; member: boolean; service: boolean }>(
      `select prosecdef, proconfig, has_function_privilege('anon', oid, 'execute') as anon,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('service_role', oid, 'execute') as service
       from pg_proc where oid = to_regprocedure('public.public_counts()')`,
    );
    expect(rows).toEqual([{ prosecdef: true, proconfig: ['search_path=""'], anon: true, member: true, service: false }]);
  });

  it("covers account deletion (Phase 14): the preview and the guard run as owner, the helper as caller, all with an empty search_path; members may call only the preview", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[]; anon: boolean; member: boolean; service: boolean }>(
      `select proname, prosecdef, proconfig, has_function_privilege('anon', oid, 'execute') as anon,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('service_role', oid, 'execute') as service
       from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('account_deletion_preview', 'guard_account_deletion', 'other_admin') order by proname`,
    );
    expect(rows).toEqual([
      { proname: "account_deletion_preview", prosecdef: true, proconfig: ['search_path=""'], anon: false, member: true, service: false },
      { proname: "guard_account_deletion", prosecdef: true, proconfig: ['search_path=""'], anon: false, member: false, service: false },
      { proname: "other_admin", prosecdef: false, proconfig: ['search_path=""'], anon: false, member: false, service: false },
    ]);
  });

  it("covers the member's own photograph ids (Phase 15b): it runs as owner with an empty search_path, for members only", async () => {
    const { rows } = await db.query<{ prosecdef: boolean; proconfig: string[]; anon: boolean; member: boolean; service: boolean }>(
      `select prosecdef, proconfig, has_function_privilege('anon', oid, 'execute') as anon,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('service_role', oid, 'execute') as service
       from pg_proc where oid = to_regprocedure('public.own_photo_ids()')`,
    );
    expect(rows).toEqual([{ prosecdef: true, proconfig: ['search_path=""'], anon: false, member: true, service: false }]);
  });

  it("covers the tag limit (Phase 15): it runs as owner with an empty search_path, and nobody may call it", async () => {
    const { rows } = await db.query<{ prosecdef: boolean; proconfig: string[]; anon: boolean; member: boolean; service: boolean }>(
      `select prosecdef, proconfig, has_function_privilege('anon', oid, 'execute') as anon,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('service_role', oid, 'execute') as service
       from pg_proc where oid = to_regprocedure('public.enforce_photo_tag_limit()')`,
    );
    expect(rows).toEqual([{ prosecdef: true, proconfig: ['search_path=""'], anon: false, member: false, service: false }]);
  });

  it("covers the upload count (Phase 17): all run as owner with an empty search_path; members may only ask, the server alone may start a count again", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[]; anon: boolean; member: boolean; service: boolean }>(
      `select proname, prosecdef, proconfig, has_function_privilege('anon', oid, 'execute') as anon,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('service_role', oid, 'execute') as service
       from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('claim_upload', 'photo_takes_claim', 'take_upload_claim', 'upload_check_passed') order by proname`,
    );
    const owner = { prosecdef: true, proconfig: ['search_path=""'], anon: false };
    expect(rows).toEqual([
      { proname: "claim_upload", ...owner, member: true, service: false },
      { proname: "photo_takes_claim", ...owner, member: false, service: false },
      { proname: "take_upload_claim", ...owner, member: false, service: false },
      { proname: "upload_check_passed", ...owner, member: false, service: true },
    ]);
  });

  it("keeps the read rule running as the caller with an empty search_path after the block clause joined it", async () => {
    const { rows } = await db.query<{ prosecdef: boolean; proconfig: string[] }>(
      `select prosecdef, proconfig from pg_proc where proname = 'can_read_photo'`,
    );
    expect(rows).toEqual([{ prosecdef: false, proconfig: ['search_path=""'] }]);
  });

  it("covers connecting a second sign-in (Phase 18a): both run as owner with an empty search_path; members may only ask", async () => {
    const { rows } = await db.query<Record<string, unknown>>(
      `select proname, prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
       from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ask_sign_in_link', 'guard_sign_in_link') order by proname`,
    );
    const owner = { prosecdef: true, proconfig: ['search_path=""'], anon: false, server: false };
    expect(rows).toEqual([
      { proname: "ask_sign_in_link", ...owner, member: true },
      { proname: "guard_sign_in_link", ...owner, member: false },
    ]);
  });

  it("covers the text cleaner: its trigger runs as owner, both have an empty search_path, and nobody can call either", async () => {
    const { rows } = await db.query<Record<string, unknown>>(
      `select proname, prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
       from pg_proc where pronamespace = 'public'::regnamespace and proname in ('clean_member_text', 'clean_text') order by proname`,
    );
    const closed = { proconfig: ['search_path=""'], member: false, anon: false, server: false };
    expect(rows).toEqual([
      { proname: "clean_member_text", prosecdef: true, ...closed },
      { proname: "clean_text", prosecdef: false, ...closed },
    ]);
  });

  it("covers Phase 19b: all have an empty search_path, and only the server may call the two that do something when asked", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; safe: boolean; member: boolean; anon: boolean; server: boolean }>(
      `select proname, prosecdef, proconfig = array['search_path=""'] as safe, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
       from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by proname collate "C"`,
      [["forget_old_admin_actions", "guard_admin_actions", "note_new_admin", "note_photo_action", "note_post_action", "note_report_action",
        "note_vouching_switch", "one_space_in_name", "vouch_by_server", "who_acts"]],
    );
    expect(rows).toHaveLength(10);
    expect(rows.filter(({ safe, member, anon }) => !safe || member || anon)).toEqual([]);
    expect(rows.filter(({ server }) => server).map(({ proname }) => proname)).toEqual(["forget_old_admin_actions", "vouch_by_server"]);
    expect(rows.filter(({ prosecdef }) => !prosecdef).map(({ proname }) => proname)).toEqual(["one_space_in_name", "who_acts"]);
  });

  it("covers the daily limits: every one has an empty search_path, members reach only their own choice, and only the server claims emails", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean; safe: boolean; member: boolean; anon: boolean; server: boolean }>(
      `select proname, prosecdef, proconfig = array['search_path=""'] as safe, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
       from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by proname collate "C"`,
      [["choose_notifications", "claim_tag_emails", "count_today", "guard_name", "my_notification_choices", "tag_emails_failed", "used_today", "wants_tag_email"]],
    );
    expect(rows).toHaveLength(8);
    expect(rows.filter(({ safe, anon }) => !safe || anon)).toEqual([]);
    expect(rows.filter(({ member }) => member).map(({ proname }) => proname)).toEqual(["choose_notifications", "my_notification_choices"]);
    expect(rows.filter(({ server }) => server).map(({ proname }) => proname)).toEqual(["claim_tag_emails", "tag_emails_failed"]);
    expect(rows.filter(({ prosecdef }) => !prosecdef).map(({ proname }) => proname)).toEqual(["count_today", "used_today", "wants_tag_email"]);
  });

  it("covers leaving and missing records: a member may only say that they leave, and only the server may ask what has no record", async () => {
    const { rows } = await db.query<Record<string, unknown>>(
      `select proname, prosecdef, proconfig = array['search_path=""'] as safe, has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
       from pg_proc where pronamespace = 'public'::regnamespace and proname in ('is_leaving', 'photos_without_record', 'start_leaving') order by proname`,
    );
    const closed = { safe: true, member: false, anon: false, server: false };
    expect(rows).toEqual([
      { proname: "is_leaving", prosecdef: false, ...closed },
      { proname: "photos_without_record", prosecdef: true, ...closed, server: true },
      { proname: "start_leaving", prosecdef: true, ...closed, member: true },
    ]);
  });
});

describe("every function in the migrations, whoever it runs as", () => {
  it("has a fixed search_path, and utc_day_start an empty one", async () => {
    const { rows } = await db.query<{ fn: string; path: string | null }>(
      `select p.proname as fn, (select c.setting from unnest(coalesce(p.proconfig, '{}')) c(setting) where c.setting ~ '^search_path=') as path
       from pg_proc p where p.pronamespace = 'public'::regnamespace and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`,
    );
    expect(rows.length).toBeGreaterThan(40);
    expect(rows.filter(({ path }) => path === null)).toEqual([]);
    expect(rows.find(({ fn }) => fn === "utc_day_start")?.path).toBe('search_path=""');
  });
});

describe("the guard itself", () => {
  const define = async (name: string, config: string, mode = "security definer") => {
    await db.exec(`create function public.${name}() returns int language sql ${mode} ${config} as $$ select 1 $$`);
  };
  const flagged = async (name: string, config: string, mode?: string) => {
    await db.exec("begin");
    try {
      await define(name, config, mode);
      return (await unsafe()).includes(`public.${name}`);
    } finally {
      await db.exec("rollback");
    }
  };

  it("flags a definer function with no setting, with public, or with pg_temp first", async () => {
    expect(await flagged("g_none", "")).toBe(true);
    expect(await flagged("g_public", "set search_path = public")).toBe(true);
    expect(await flagged("g_public_auth", "set search_path = public, auth")).toBe(true);
    expect(await flagged("g_temp_first", "set search_path = pg_temp, public")).toBe(true);
    expect(await flagged("g_other_setting", "set work_mem = '4MB'")).toBe(true);
  });

  it("accepts an empty search_path, or one that ends in pg_temp", async () => {
    expect(await flagged("g_empty", "set search_path = ''")).toBe(false);
    expect(await flagged("g_temp_last", "set search_path = public, pg_temp")).toBe(false);
    expect(await flagged("g_catalog_temp", "set search_path = pg_catalog, pg_temp")).toBe(false);
  });

  it("leaves a function that runs with its caller's rights alone", async () => {
    expect(await flagged("g_invoker", "set search_path = public", "security invoker")).toBe(false);
  });

  it("looks in every schema, not only public", async () => {
    await db.exec("begin");
    try {
      await db.exec(`create schema private; create function private.g_elsewhere() returns int language sql security definer as $$ select 1 $$`);
      expect(await unsafe()).toContain("private.g_elsewhere");
    } finally {
      await db.exec("rollback");
    }
  });
});
