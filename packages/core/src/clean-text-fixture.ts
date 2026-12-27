import type { PGlite } from "@electric-sql/pglite";
import { newcomerId } from "./base-table-flows-fixture";
import { people } from "./base-table-rights-fixture";
import { readSupabase } from "./definer-chain-fixture";
import { actAs, callers, codeOf, joinSql, story, type Caller } from "./posts-fixture";
import { openClaimsWorld } from "./upload-claims-fixture";

// Phase 17e: the database tidies the text members type, and holds the app's rule for names. The world is the database as it is live.
// `migrated` applies this phase.
export const cleanName = "20261227180000_clean_text";
export const cleanUp = () => readSupabase(`migrations/${cleanName}.sql`);
export const cleanDown = () => readSupabase(`rollbacks/${cleanName}.down.sql`);
export const cleanPre = () => readSupabase(`checks/${cleanName}.pre.sql`);
export const cleanPost = () => readSupabase(`checks/${cleanName}.post.sql`);

export async function openCleanWorld(options: { migrated: boolean }) {
  const db = await openClaimsWorld({ migrated: true });
  if (options.migrated) await db.exec(cleanUp());
  return db;
}

/** A text as SQL. */
export const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** What the database's own cleaner makes of many texts. Run as the owner: nobody else may call it. */
export const cleanedByDatabase = async (db: PGlite, texts: readonly string[]) =>
  (
    await db.query<{ saved: string | null }>(
      `select public.clean_text(typed) as saved from unnest($1::text[]) with ordinality as given (typed, place) order by place`,
      [texts],
    )
  ).rows.map(({ saved }) => saved);

const postKey = "7d3f5a52-0c2e-4f6e-9a55-0000000017e0";
const profileField = (column: "city" | "profession") => ({
  save: (text: string) => `update public.profiles set ${column} = ${quoted(text)} where id = '${callers.member}'`,
  saved: `select ${column} as text from public.profiles where id = '${callers.member}'`,
});

/** Every text a member can save: how a signed-in member writes it straight to the database, and where it is then. */
export const TEXT_FIELDS = {
  caption: {
    save: (text: string) => joinSql(postKey, `p_caption := ${quoted(text)}`),
    saved: `select caption as text from public.posts where post_key = '${postKey}'`,
  },
  city: profileField("city"),
  profession: profileField("profession"),
  "report note": {
    save: (text: string) =>
      `insert into public.photo_reports (photo_id, reason, note)
       select id, 'other', ${quoted(text)} from public.photos where uploader_id = '${people.ravi}' order by id desc limit 1`,
    saved: `select note as text from public.photo_reports where reporter_id = '${callers.member}' order by created_at desc limit 1`,
  },
} as const;
export type TextField = keyof typeof TEXT_FIELDS;
export const textFields = Object.keys(TEXT_FIELDS) as TextField[];

/** Saves a text as a signed-in member, and reads what is there. Everything is rolled back. */
export async function savedAs(db: PGlite, field: TextField, text: string): Promise<string | null> {
  const { save, saved } = TEXT_FIELDS[field];
  let found: string | null = null;
  await story(db, async () => {
    await actAs(db, "member", save(text));
    const { rows } = await db.query<{ text: string | null }>(saved);
    if (rows.length !== 1) throw new Error(`${field}: ${rows.length} rows`);
    found = rows[0]!.text;
  });
  return found;
}

/** The code the database answers a text with, or "ran". */
export async function answerTo(db: PGlite, as: Caller, sql: string): Promise<string> {
  let code = "";
  await story(db, async () => {
    code = await codeOf(actAs(db, as, sql));
  });
  return code;
}

export const renameSql = (name: string, who: string = callers.member) => `update public.profiles set username = ${quoted(name)} where id = '${who}'`;
/** The row the app's first form saves. */
export const joinSchoolSql = (name: string) =>
  `insert into public.profiles (id, username, school_number, joining_year, passout_year, girls_hostel, city, profession, status, role)
   values ('${newcomerId}', ${quoted(name)}, '7717', null, 1999, false, null, null, 'pending', 'alumnus')`;

/** Every rule on every table, which the shared catalogue leaves out. */
export const tableRules = async (db: PGlite) =>
  (
    await db.query<{ rule: string }>(
      `select conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) as rule from pg_constraint
       where connamespace = 'public'::regnamespace order by 1`,
    )
  ).rows.map(({ rule }) => rule);
