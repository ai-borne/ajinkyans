import { readSupabase } from "./definer-chain-fixture";
import { expiryUp, openExpiryWorld } from "./share-link-expiry-fixture";

// The fix to Phase 11: on Supabase, archive_glance was created with every right for the service role (default
// privileges), and Phase 11 revoked only insert and update. This migration leaves it read only. The world is the
// database as it is live: every migration up to Phase 11, with Supabase's default grants, and the links already made.
export const readOnlyName = "20261220160000_glance_read_only";
export const readOnlyUp = () => readSupabase(`migrations/${readOnlyName}.sql`);
export const readOnlyDown = () => readSupabase(`rollbacks/${readOnlyName}.down.sql`);
export const readOnlyPre = () => readSupabase(`checks/${readOnlyName}.pre.sql`);
export const readOnlyPost = () => readSupabase(`checks/${readOnlyName}.post.sql`);

export async function openReadOnlyWorld(options: { migrated: boolean }) {
  const db = await openExpiryWorld({ migrated: false });
  await db.exec(expiryUp());
  if (options.migrated) await db.exec(readOnlyUp());
  return db;
}

// Every right anyone but the owner holds on archive_glance, as Postgres writes it (r read, a add, w change, d remove,
// D empty, x reference, t trigger, m maintain), table-wide and per column.
export const glanceRightsSql = `
  select coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                   from pg_class c, unnest(coalesce(c.relacl, '{}')) r
                   where c.oid = 'public.archive_glance'::regclass and split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)), '')
         || ' | ' ||
         coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname)
                   from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                   where a.attrelid = 'public.archive_glance'::regclass and a.attnum > 0 and not a.attisdropped), '') as rights`;
