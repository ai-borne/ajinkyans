import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "./constants";
import { block, idsOf, openReportsWorld, people, report, reportsBlocksDown, reportsBlocksUp, shots, statusOf } from "./reports-blocks-fixture";

// Phase 8's rollback: everything it added goes, Phase 4's read rule, the old notice rule, search_photos and its index come
// back exactly, and photographs the reports held stay held and are listed for an admin to look at.
let before: PGlite;
let undone: PGlite;
let listed: Record<string, unknown>[] | undefined;
let listedAgain: Record<string, unknown>[] | undefined;
let countsBefore: Record<string, number> | undefined;

const counts = async (db: PGlite) =>
  (await db.query<Record<string, number>>(
    `select (select count(*)::int from public.photos) as photos,
            (select count(*)::int from public.photo_tags) as tags,
            (select count(*)::int from public.photo_likes) as likes,
            (select count(*)::int from public.notifications where kind in ('${NOTICE_KINDS.tag}', '${NOTICE_KINDS.like}')) as notices`,
  )).rows[0];

// The rules the rollback must restore, read the same way from both databases.
const shape = async (db: PGlite) =>
  (await db.query(
    `select
       (select md5(prosrc) from pg_proc where proname = 'can_read_photo') as read_rule,
       (select md5(prosrc) || ' ' || pg_get_function_identity_arguments(oid) from pg_proc where proname = 'search_photos') as search,
       (select has_function_privilege('authenticated', oid, 'execute') from pg_proc where proname = 'search_photos') as members_search,
       (select has_function_privilege('anon', oid, 'execute') from pg_proc where proname = 'search_photos') as anon_search,
       (select pg_get_indexdef('public.photos_capture_order_idx'::regclass)) as capture_index,
       (select string_agg(polname || ':' || pg_get_expr(polqual, polrelid), ' ' order by polname)
          from pg_policy where polrelid = 'public.notifications'::regclass) as notice_rules`,
  )).rows[0];

beforeAll(async () => {
  [before, undone] = await Promise.all([openReportsWorld({ migrated: false }), openReportsWorld({ migrated: false })]);
  await undone.exec(reportsBlocksUp());
  for (const who of [people.one, people.two, people.three]) await report(undone, who, shots.clear);
  await block(undone, people.one, people.pest);
  countsBefore = await counts(undone);
  listed = (await undone.exec(reportsBlocksDown())).at(-1)?.rows;
  listedAgain = (await undone.exec(reportsBlocksDown())).at(-1)?.rows;
}, 120_000);
afterAll(async () => {
  await Promise.all([before?.close(), undone?.close()]);
});

describe("the rollback", () => {
  it("drops the tables, the functions, the triggers and the reason type", async () => {
    const left = (await undone.query(
      `select to_regclass('public.photo_reports')::text as reports, to_regclass('public.photo_report_holds')::text as holds,
              to_regclass('public.member_blocks')::text as blocks, to_regtype('public.report_reason')::text as reason,
              (select count(*)::int from pg_proc where proname in
                ('resolve_photo_report', 'note_photo_report', 'enforce_report_cap')) as fns`,
    )).rows[0];
    expect(left).toEqual({ reports: null, holds: null, blocks: null, reason: null, fns: 0 });
  });

  it("restores Phase 4's can_read_photo, the old notices rule, search_photos with its grants, and its index", async () => {
    expect(await shape(undone)).toEqual(await shape(before));
  });

  it("removes report notices and touches no photograph, tag, like or other notice", async () => {
    const reports = await undone.query(`select 1 from public.notifications where kind in ($1, $2)`, [
      NOTICE_KINDS.report,
      NOTICE_KINDS.reportHold,
    ]);
    expect(reports.rows).toEqual([]);
    expect(await counts(undone)).toEqual(countsBefore);
  });

  it("leaves a photograph the reports held still held, and lists it for an admin instead of releasing it", async () => {
    expect(await statusOf(undone, shots.clear)).toEqual({ s: "quarantined", removed: false });
    expect(listed?.map((row) => row.photo_id)).toEqual([shots.clear]);
  });

  it("is safe to run twice: the second run lists nothing and changes nothing", async () => {
    expect(listedAgain).toEqual([]);
    expect(await shape(undone)).toEqual(await shape(before));
  });

  it("lets the blocker see the blocked member's photographs again, through search_photos as before", async () => {
    expect(await idsOf(undone, people.one, `select id from public.search_photos()`)).toContain(shots.pestShot);
  });
});
