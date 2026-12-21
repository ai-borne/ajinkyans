import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  REFERENCES_AFTER,
  REFERENCES_BEFORE,
  catalogue,
  deleteAccountSql,
  deletionDown,
  deletionPost,
  deletionPre,
  deletionUp,
  extra,
  openDeletionWorld,
  people,
  references,
  retiredThere,
  rowCounts,
} from "./account-deletion-fixture";
import { removeCaptainsDown } from "./former-captain-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// The migration's shape, the read-only queries Sunil runs in the SQL editor before and after applying Phase 14, and the
// rollback, tested like code.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openDeletionWorld({ migrated: false })));
  await after.exec(deletionUp());
  await after.exec(deletionUp());
  await undone.exec(deletionUp());
  await undone.exec(deletionDown());
  await undone.exec(deletionDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the migration", () => {
  it("starts from the references as they are live", async () => {
    expect(await references(before)).toEqual(REFERENCES_BEFORE);
  });

  it("writes one rule per reference, exactly as planned, even run twice", async () => {
    expect(await references(after)).toEqual(REFERENCES_AFTER);
  });

  it("lets a tag and a vouch lose their maker, and keeps a photograph's uploader required", async () => {
    const { rows } = await after.query<{ col: string; required: boolean }>(
      `select attrelid::regclass::text || '.' || attname as col, attnotnull as required from pg_attribute
       where (attrelid, attname) in (('public.photo_tags'::regclass, 'created_by'), ('public.vouches'::regclass, 'vouched_by'),
                                     ('public.photos'::regclass, 'uploader_id'))
       order by 1`,
    );
    expect(rows).toEqual([
      { col: "photo_tags.created_by", required: false },
      { col: "photos.uploader_id", required: true },
      { col: "vouches.vouched_by", required: false },
    ]);
  });

  it("drops the captains' record, and changes no row and no right on any other table", async () => {
    expect(await retiredThere(after)).toBe(false);
    expect(await rowCounts(after)).toEqual(await rowCounts(before));
    const rights = async (db: PGlite) => ((await catalogue(db)) as { rights: unknown }).rights;
    expect(await rights(after)).toEqual(await rights(before));
  });

  it("adds the preview for members only, and a guard and a helper nobody may call, each with an empty search_path", async () => {
    const { rows } = await after.query(
      `select p.proname as fn, p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
              pg_get_function_result(p.oid) as result,
              coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text) from unnest(coalesce(p.proacl, '{}')) r
                        where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
       from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname in ('account_deletion_preview', 'guard_account_deletion', 'other_admin') order by 1`,
    );
    expect(rows).toEqual([
      {
        fn: "account_deletion_preview",
        definer: true,
        volatility: "s",
        config: ['search_path=""'],
        result: "TABLE(photographs integer, likes integer, links integer, last_admin boolean)",
        callers: "authenticated=X",
      },
      { fn: "guard_account_deletion", definer: true, volatility: "v", config: ['search_path=""'], result: "trigger", callers: "" },
      { fn: "other_admin", definer: false, volatility: "s", config: ['search_path=""'], result: "uuid", callers: "" },
    ]);
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await runChecks(before, deletionPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(3);
    expect(failing(rows)).toEqual([]);
    onlyReads(deletionPre());
  });

  it("warns once the migration is applied", async () => {
    expect(failing(await runChecks(after, deletionPre()))).toEqual([1, 2]);
  });

  it("prints who was captain, to save before the record is dropped", async () => {
    const saved = (await runChecks(before, deletionPre())).filter((row) => row.check.startsWith("SAVE"));
    expect(saved.map((row) => row.detail)).toEqual([`1998:${extra.formerCaptain} by ${people.admin}`]);
  });

  it("keeps the row counts, the rows that name a member, and a fingerprint of every table right", async () => {
    const kept = keep(await runChecks(before, deletionPre())).join("\n");
    expect(kept).toMatch(/profiles=7\b/);
    expect(kept).toMatch(/vouches with a voucher=1\b/);
    expect(kept).toMatch(/table rights=[0-9a-f]{32}/);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await runChecks(after, deletionPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(7);
    expect(failing(rows)).toEqual([]);
    onlyReads(deletionPost());
  });

  it("says not ok, without stopping, before the migration", async () => {
    expect(failing(await runChecks(before, deletionPost()))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await runChecks(after, deletionPost()))).toEqual(keep(await runChecks(before, deletionPre())));
  });

  it("says not ok if anyone else may call the preview, or a function's body changes", async () => {
    for (const change of [
      `grant execute on function public.account_deletion_preview() to anon`,
      `grant execute on function public.other_admin(uuid) to authenticated`,
      `create or replace function public.other_admin(p_profile uuid) returns uuid language sql stable set search_path = ''
         as $$ select p_profile $$`,
    ]) {
      await after.exec("begin");
      try {
        await after.exec(change);
        expect({ change, failing: failing(await runChecks(after, deletionPost())).length > 0 }).toEqual({ change, failing: true });
      } finally {
        await after.exec("rollback");
      }
    }
  });
});

describe("the rollback", () => {
  it("restores every old rule except the captains' record, and leaves every other function and right as it was", async () => {
    const withoutRetired = Object.fromEntries(
      Object.entries(REFERENCES_BEFORE).filter(([reference]) => !reference.startsWith("retired_batch_captains.")),
    );
    expect(await references(undone)).toEqual(withoutRetired);
    expect(await retiredThere(undone)).toBe(false);
    expect(await catalogue(undone)).toEqual(await catalogue(before));
  });

  it("leaves the database ready for the pre-check again, apart from the captains' record it cannot bring back", async () => {
    expect(failing(await runChecks(undone, deletionPre()))).toEqual([]);
  });

  it("refuses to run, changing nothing, once an account deletion has left a row without its member", async () => {
    await after.exec("begin");
    try {
      await after.query(deleteAccountSql, [people.ravi]);
      const outcome = await after.exec(deletionDown()).then(
        () => "ran",
        (error: { message?: string }) => String(error.message),
      );
      expect(outcome).toMatch(/lost their member/);
    } finally {
      await after.exec("rollback");
    }
    expect(await references(after)).toEqual(REFERENCES_AFTER);
  });
});

describe("the Phase 4 rollback, once this is applied", () => {
  it("refuses at once, changing nothing, because the captains' record it needs is gone", async () => {
    const guard = `select count(*)::int as n from pg_constraint where conname = 'profiles_role_not_captain'`;
    const kept = (await after.query(guard)).rows;
    const outcome = await after.exec(removeCaptainsDown()).then(
      () => "ran",
      (error: { message?: string }) => String(error.message),
    );
    expect(outcome).toMatch(/cannot run; nothing was changed/);
    expect((await after.query(guard)).rows).toEqual(kept);
  });
});
