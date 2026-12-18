import type { PGlite } from "@electric-sql/pglite";
import { ids, rows, rowsOf } from "./definer-harness";

export const call = (sql: string, params: unknown[] = []) => (db: PGlite) => rowsOf(db, sql, params);

const key = (id: string, file: string) => `'photos/${id}/${file}.webp'`;
export const onePhoto = `insert into photos (id, uploader_id, display_key, master_key)
  values ('${rows.photo}', '${ids.member}', ${key(rows.photo, "display")}, ${key(rows.photo, "master")});`;
export const clearPhoto = `insert into photos (id, uploader_id, display_key, master_key, moderation_status)
  values ('${rows.photo}', '${ids.member}', ${key(rows.photo, "display")}, ${key(rows.photo, "master")}, 'clear');`;
export const photosBy = (count: number) => `insert into photos (id, uploader_id, display_key, master_key)
  select g.id, '${ids.member}', 'photos/' || g.id || '/display.webp', 'photos/' || g.id || '/master.webp'
  from (select gen_random_uuid() as id from generate_series(1, ${count})) g;`;
export const pendingNote = `insert into notifications (id, user_id, kind, photo_id, school_number, actor_id, email_status)
  values ('${rows.note}', '${ids.victim}', 'photo_tag', '${rows.photo}', '1005', '${ids.member}', 'pending');`;

export const probeProfiles = (columns: string, values: string) =>
  `create temp table profiles (${columns}); insert into profiles values ${values};`;
export const probeFlags = (flag: string, enabled: boolean) =>
  `create temp table app_flags (key text, enabled boolean); insert into app_flags values ('${flag}', ${enabled});`;
