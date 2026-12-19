import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

// A database built the way Supabase builds it: the real migrations, in order, on top of the few things Supabase
// provides itself (roles, the auth schema, pgcrypto). Nothing here copies a function body, so a test sees the real ones.
export const supabaseDir = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
export const hardeningName = "20261218230000_harden_definer_search_path";
export const readSupabase = (path: string) => readFileSync(join(supabaseDir, path), "utf8");

const platform = `
  create role authenticated; create role anon; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  grant usage on schema public, auth to authenticated, anon, service_role;
  grant execute on function auth.uid() to authenticated, anon, service_role;
`;

export const migrationNames = () =>
  readdirSync(join(supabaseDir, "migrations"))
    .filter((file) => file.endsWith(".sql"))
    .map((file) => file.slice(0, -4))
    .sort();

// `before` stops the replay ahead of the named migration; `through` includes it.
export async function openChainDb(stop: { before?: string; through?: string } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(platform);
  for (const name of migrationNames()) {
    if (stop.before !== undefined && name >= stop.before) break;
    await db.exec(readSupabase(`migrations/${name}.sql`));
    if (stop.through === name) break;
  }
  return db;
}
