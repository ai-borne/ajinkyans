import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { down, failingAfter, openWorld, post, pre, up } from "./phase-19b-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// Sunil runs these two by hand around the migration, so they have to notice when the record is not whole, or not safe.
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([openWorld("record", { migrated: false }), openWorld("record", { migrated: true })]);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

describe("the checks around the record of admin actions", () => {
  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [pre("record"), post("record")]) onlyReads(sql);
    const [first, last] = [await runChecks(before, pre("record")), await runChecks(after, post("record"))];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([2, 6]);
    expect(keep(last)).toEqual(keep(first));
    expect(keep(last)).toHaveLength(2);
    expect(failing(await runChecks(after, pre("record")))).toEqual([1]);
    expect(await failingAfter(after, pre("record"), down("record"))).toEqual([]);
    expect(failing(await runChecks(before, post("record")))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it.each([
    [up("record").replaceAll("365 days", "1 day"), [1]],
    ["alter function public.note_photo_action() security invoker", [1]],
    ["grant execute on function public.forget_old_admin_actions() to authenticated", [2]],
    ["grant execute on function public.who_acts() to anon", [2]],
    ["alter table public.admin_actions disable trigger admin_actions_guard", [3]],
    ["drop trigger photos_admin_record on public.photos", [3]],
    ["grant insert on public.admin_actions to service_role", [4]],
    ["grant update (item_id) on public.admin_actions to authenticated", [4]],
    ["create policy everyone on public.admin_actions for select to authenticated using (true)", [4]],
    ["alter table public.admin_actions disable row level security", [4]],
    ["alter table public.admin_actions drop constraint admin_actions_admin_id_fkey", [5]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post("record"), change)).toEqual(rows);
  });
});
