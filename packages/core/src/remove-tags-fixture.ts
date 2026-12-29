import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { openWorld } from "./phase-19b-fixture";
import { actAs, burst, people, type Caller } from "./posts-fixture";

// Phase 20b: a tag can be taken off a photograph. The world is the database as it is live, with every migration before this one, and the
// members and photographs of the earlier worlds. `migrated` applies this one.
export const NAME = "20270104120000_remove_tags";
export const [up, down, pre, post] = [`migrations/${NAME}.sql`, `rollbacks/${NAME}.down.sql`, `checks/${NAME}.pre.sql`, `checks/${NAME}.post.sql`].map(readSupabase) as [string, string, string, string];
const BETWEEN = ["20270102120000_open_sessions_only", "20270102130000_leave_nothing", "20270102140000_reading_pace", "20270103120000_tag_numbers"];

export async function openTagWorld(options: { migrated: boolean }) {
  const db = await openWorld("close", { migrated: true });
  for (const name of BETWEEN) await db.exec(readSupabase(`migrations/${name}.sql`));
  if (options.migrated) await db.exec(up);
  return db;
}

/** One of Ravi's, whom the tests call the uploader. */
export const PHOTO = burst[0]!;
export const OTHER_PHOTO = burst[1]!;
// School numbers by member; nobody has 1204 or 88.
export const NUMBERS = { ravi: "5002", mira: "5003", lata: "5005", kiran: "5006", nobody: "1204" } as const;
export const tagNo = (n: number) => `00000000-0000-4000-8000-0000000204${String(n).padStart(2, "0")}`;
/** A tag as it stands in the table, written by the owner. `by` is empty once its maker has deleted their account. */
export const tagSql = (id: string, number: string, by: string | null, photo = PHOTO) =>
  `insert into public.photo_tags (id, photo_id, school_number, created_by) values ('${id}', '${photo}', '${number}', ${by ? `'${by}'` : "null"});`;
export const noTags = "delete from public.photo_tags; delete from public.notifications;";
export const at = (path: string) => `select set_config('request.path', '${path}', true);`;
export const confirming = (on: boolean) => `update public.app_flags set enabled = ${on} where key = 'vouching';`;

export const removeSql = (id: string, photo = PHOTO) => `select public.remove_tag('${photo}', '${id}') as id`;
export const listSql = (photo = PHOTO) => `select * from public.removable_tags('${photo}')`;
export type RemovableRow = { id: string; name: string; own: boolean };

export const remove = async (db: PGlite, as: Caller, id: string, photo = PHOTO) => (await actAs<{ id: string | null }>(db, as, removeSql(id, photo)))[0]!.id;
/** Asks as the server, inside a story, and keeps what was done. */
export async function asServer<T extends Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("select set_config('request.jwt.claim.sub', '', true)");
  await db.exec("set local role service_role");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role").catch(() => undefined);
  }
}
/** Adds numbers the way the tag route does, and gives the ones that were saved. */
export const addTags = async (db: PGlite, as: Caller, by: string, numbers: string[], photo = PHOTO) =>
  (
    await actAs<{ school_number: string }>(
      db,
      as,
      `insert into public.photo_tags (photo_id, school_number, created_by) values ${numbers.map((number) => `('${photo}', '${number}', '${by}')`).join(", ")}
       on conflict (photo_id, school_number) do nothing returning school_number`,
    )
  ).map((row) => row.school_number);
export const numbersOn = async (db: PGlite, photo = PHOTO) =>
  (await db.query<{ school_number: string }>("select school_number from public.photo_tags where photo_id = $1 order by 1", [photo])).rows.map((row) => row.school_number);
export const rowsOf = async (db: PGlite, sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
export const tagNoticesFor = (db: PGlite, member: string) => rowsOf(db, `select photo_id, email_status from public.notifications where kind = 'photo_tag' and user_id = '${member}'`);
export { people };
