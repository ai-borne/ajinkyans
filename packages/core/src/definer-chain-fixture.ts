import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { SUPABASE_API_ROLES, SUPABASE_DEFAULT_GRANTS } from "./supabase-defaults";

// A database built the way Supabase builds it: the real migrations, in order, on top of the few things Supabase
// provides itself (roles, the auth schema with the sign-in service's own role, pgcrypto). Nothing here copies a function body, so a test sees the real ones.
export const supabaseDir = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
export const hardeningName = "20261218230000_harden_definer_search_path";
export const readSupabase = (path: string) => readFileSync(join(supabaseDir, path), "utf8");

const platform = `
  ${SUPABASE_API_ROLES}
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create table auth.identities (
    id uuid primary key default gen_random_uuid(),
    provider_id text not null,
    user_id uuid not null references auth.users (id) on delete cascade,
    identity_data jsonb not null default '{}',
    provider text not null,
    unique (provider_id, provider)
  );
  alter table auth.identities enable row level security;
  create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade, not_after timestamptz, created_at timestamptz default now());
  alter table auth.sessions enable row level security;
  create table auth.refresh_tokens (id bigint generated always as identity primary key, session_id uuid references auth.sessions (id) on delete cascade);
  alter table auth.refresh_tokens enable row level security;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  create role supabase_auth_admin noinherit bypassrls;
  grant all on schema auth to supabase_auth_admin;
  grant all on all tables in schema auth to supabase_auth_admin;
  grant usage on schema public, auth to authenticated, anon, service_role;
  grant execute on function auth.uid() to authenticated, anon, service_role;
  ${SUPABASE_DEFAULT_GRANTS}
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
