import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { openOneCallWorld, people, runAs } from "./one-call-fixture";
import { photoObjectKeys } from "./photo-keys";
import type { PhotoCopies } from "./photo-copies";

// The master key migration (20261222140000_master_jpeg_key.sql): the database accepts the file name uploads have used
// since the stored original became a JPEG. The world is the database as it is live (every migration through speed fix 2,
// Supabase's default grants) with the earlier worlds' members and photographs. `migrated` applies this migration.
export const masterKeyName = "20261222140000_master_jpeg_key";
export const masterKeyUp = () => readSupabase(`migrations/${masterKeyName}.sql`);
export const masterKeyDown = () => readSupabase(`rollbacks/${masterKeyName}.down.sql`);
export const masterKeyPre = () => readSupabase(`checks/${masterKeyName}.pre.sql`);
export const masterKeyPost = () => readSupabase(`checks/${masterKeyName}.post.sql`);

export const newPhotoId = "00000000-0000-4000-8000-000000002301";
export const otherPhotoId = "00000000-0000-4000-8000-000000002302";

export async function openMasterKeyWorld(options: { migrated: boolean }) {
  const db = await openOneCallWorld({ migrated: true });
  if (options.migrated) await db.exec(masterKeyUp());
  return db;
}

// The row an upload saves (apps/web/lib/upload-photo.ts), under the names the app really gives its files.
export const uploadSql = (keys: Partial<PhotoCopies<string>> = {}) => {
  const { master, display, thumb } = { ...photoObjectKeys(newPhotoId), ...keys };
  return `insert into public.photos (id, uploader_id, display_key, master_key, thumb_key, width, height, upload_key,
            capture_year, capture_on, batch_year, house, occasion, occasion_note, moderation_status)
          values ('${newPhotoId}', '${people.ravi}', '${display}', '${master}', '${thumb}', 640, 480,
            '00000000-0000-4000-8000-000000002399', null, null, 2002, null, null, null, 'pending')`;
};

/** What the database says to an upload by a vouched member: "saved", or the rule that refused it. Always rolled back. */
export const uploadAnswer = (db: PGlite, keys?: Partial<PhotoCopies<string>>) =>
  runAs(db, "uploader", uploadSql(keys)).then(
    () => "saved",
    (error: { code?: string; constraint?: string }) => `${error.code} ${error.constraint}`,
  );
