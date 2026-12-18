import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const folder = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");

export const migration = readFileSync(join(folder, "migrations/20261218120000_photo_thumbnails.sql"), "utf8");
export const rollback = readFileSync(join(folder, "rollbacks/20261218120000_photo_thumbnails.down.sql"), "utf8");

// The test database is a small copy of the schema. These two rules are copied from 20261206120000_schema.sql
// so the migration is tried against the rule it changes, not a database that never had it.
export const originalKeyRules = `
  alter table photos add constraint photos_display_key check (display_key = 'photos/' || id::text || '/display.webp');
  alter table photos add constraint photos_master_key check (master_key = 'photos/' || id::text || '/master.webp');
`;

export const CHECK = "23514";

export const photoId = (n: number) => `00000000-0000-4000-8000-0000000e${String(n).padStart(4, "0")}`;
