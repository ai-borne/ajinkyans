import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { people } from "./base-table-rights-fixture";
import { mixedTexts, TEXT_EXAMPLES } from "./clean-text-examples";
import { cleanDown, cleanedByDatabase, cleanPost, cleanPre, cleanUp, openCleanWorld, renameSql } from "./clean-text-fixture";
import { codeOf, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks, type CheckRow } from "./read-only-checks";

// Sunil runs these two by hand around the migration, so they have to notice what is not as it should be.
let before: PGlite;
let after: PGlite;
let kept: string[];

beforeAll(async () => {
  [before, after] = await Promise.all([1, 2].map(() => openCleanWorld({ migrated: false })));
  kept = keep(await runChecks(after, cleanPre()));
  await after.exec(cleanUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

async function rowsAfter(db: PGlite, check: string, change: string) {
  let rows: CheckRow[] = [];
  await story(db, async () => {
    await db.exec(change);
    rows = (await db.query<CheckRow>(check)).rows;
  });
  return rows;
}
const failingAfter = async (db: PGlite, check: string, change: string) => failing(await rowsAfter(db, check, change));

describe("the checks around the text cleaner", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [cleanPre(), cleanPost()]) onlyReads(sql);
    const [pre, post] = [await runChecks(before, cleanPre()), await runChecks(after, cleanPost())];
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([5, 5]);
    expect(kept).toHaveLength(2);
    expect(keep(post)).toEqual(kept);
  });

  it("the pre-check says so once the migration is applied, and is content again after the rollback", async () => {
    expect(failing(await runChecks(after, cleanPre()))).toEqual([1, 2]);
    expect(await failingAfter(after, cleanPre(), cleanDown())).toEqual([]);
  });

  it("the pre-check counts the saved texts that would change, and shows what each would become", async () => {
    const rows = await rowsAfter(before, cleanPre(), `update public.profiles set city = E'Pu\\u200Bne' where id = '${people.mira}'`);
    expect(failing(rows)).toEqual([4]);
    expect(rows[3]!.detail).toBe(`1 to tidy: city ${people.mira}: 5 characters become 4, "Pune"`);
  });

  it("the pre-check tidies as the migration does", async () => {
    const texts = [...TEXT_EXAMPLES.map(([, typed]) => typed), ...mixedTexts(2_000)];
    const steps = cleanPre().replace(/ {2}texts \(kind[\s\S]*?\n {2}\),\n/, `  texts (kind, id, typed) as (select 'given', place, typed from unnest($1::text[]) with ordinality as given (typed, place)),\n`);
    const { rows } = await before.query<{ saved: string | null }>(
      `${steps.slice(0, steps.indexOf("  untidy as")).replace(/,\s*$/, "")} select saved from tidied order by id`,
      [texts],
    );
    expect(rows.map(({ saved }) => saved)).toEqual(await cleanedByDatabase(after, texts));
  });

  it("the pre-check names each profile whose name breaks the rule, and the migration then stops and changes nothing", async () => {
    const name = "R\u0430vi";
    const rows = await rowsAfter(before, cleanPre(), renameSql(name));
    expect(failing(rows)).toEqual([5]);
    expect(rows[4]!.detail).toContain(`1 that do not: ${people.mira}: "${name}"`);
    await story(before, async () => {
      await before.exec(renameSql(name));
      expect(await codeOf(before.exec(cleanUp()))).toBe("23514");
    });
    expect(failing(await runChecks(before, cleanPre()))).toEqual([]);
  });

  it("the post-check says so when the migration has not been applied", async () => {
    expect(failing(await runChecks(before, cleanPost()))).toEqual([1, 2, 3, 4, 5]);
  });

  it.each([
    [`alter table public.posts disable trigger posts_clean_text`, [3, 5]],
    [`drop trigger profiles_clean_text on public.profiles`, [3, 5]],
    [`drop trigger profiles_clean_text on public.profiles; create trigger profiles_clean_text before insert or update of city on public.profiles
      for each row execute function public.clean_member_text()`, [3]],
    [`alter function public.clean_member_text() security invoker`, [1]],
    [`alter function public.clean_text(text) set search_path = public`, [1]],
    [`grant execute on function public.clean_text(text) to authenticated`, [2]],
    [`alter table public.profiles drop constraint profiles_username_letters`, [4]],
    [`alter table public.profiles drop constraint profiles_username_letters; alter table public.profiles add constraint profiles_username_letters check (username <> '')`, [4]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, cleanPost(), change)).toEqual(rows);
  });
});
