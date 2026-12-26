import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { openTagLimitWorld } from "./photo-tag-limit-fixture";
import { tableRightsSql } from "./table-rights";

// The right a member needs for the API to hand back the tags it saved. The world is the database as it is live, with the tag limit.
// `migrated` applies this change.
export const tagIdName = "20261226180000_tag_id_readable";
export const tagIdUp = () => readSupabase(`migrations/${tagIdName}.sql`);
export const tagIdDown = () => readSupabase(`rollbacks/${tagIdName}.down.sql`);
export const tagIdPre = () => readSupabase(`checks/${tagIdName}.pre.sql`);
export const tagIdPost = () => readSupabase(`checks/${tagIdName}.post.sql`);

export async function openTagIdWorld(options: { migrated: boolean }) {
  const db = await openTagLimitWorld({ migrated: true });
  if (options.migrated) await db.exec(tagIdUp());
  return db;
}

export const tagRights = async (db: PGlite) => (await db.query<{ rights: string }>(tableRightsSql("public.photo_tags"))).rows[0]!.rights;
