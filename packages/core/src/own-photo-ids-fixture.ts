import type { PGlite } from "@electric-sql/pglite";
import { deletionUp, openDeletionWorld } from "./account-deletion-fixture";
import { readSupabase } from "./definer-chain-fixture";

// Phase 15b: own_photo_ids(), the list account deletion builds file keys from. The world is the account-deletion world
// with Phase 14 applied (every migration through it, Supabase's default grants), where Ravi has a held and a removed
// photograph and Mira has one Ravi removed: rows the member's own session cannot read, whose files must still go.
// `migrated` applies this phase.
export const ownIdsName = "20261221160000_own_photo_ids";
export const ownIdsUp = () => readSupabase(`migrations/${ownIdsName}.sql`);
export const ownIdsDown = () => readSupabase(`rollbacks/${ownIdsName}.down.sql`);
export const ownIdsPre = () => readSupabase(`checks/${ownIdsName}.pre.sql`);
export const ownIdsPost = () => readSupabase(`checks/${ownIdsName}.post.sql`);

export async function openOwnIdsWorld(options: { migrated: boolean }) {
  const db = await openDeletionWorld({ migrated: false });
  await db.exec(deletionUp());
  if (options.migrated) await db.exec(ownIdsUp());
  return db;
}

export const ownIdsSql = `select * from public.own_photo_ids()`;

/** Every photograph id the member posted, read as the owner: what own_photo_ids() must give that member. */
export const allPostedBy = async (db: PGlite, who: string) =>
  (await db.query<{ id: string }>(`select id from public.photos where uploader_id = $1 order by id`, [who])).rows;

// The function's shape, its callers and its body, for comparing a database before and after.
export const shapeSql = `
  select p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
         pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
         has_function_privilege('anon', p.oid, 'execute') as anon,
         has_function_privilege('authenticated', p.oid, 'execute') as member,
         has_function_privilege('service_role', p.oid, 'execute') as service
  from pg_proc p where p.oid = to_regprocedure('public.own_photo_ids()')`;
