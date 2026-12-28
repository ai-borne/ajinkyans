// Test support: what Supabase sets up before any migration runs, shared by every PGlite test database. The three API
// roles (the service role skips row security, as the server's own client does on Supabase) and the one the API itself signs in as, then what Supabase does to every table, function and sequence created in public: it grants ALL of it to those
// roles, by default privileges. A migration that wants fewer rights must revoke them itself. Without this a test database
// is stricter than the real one, and a missing revoke passes here but not live: Phase 11's archive_glance kept delete,
// truncate, references, trigger and maintain for the service role on the live database while every test here passed.
export const SUPABASE_API_ROLES = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create role authenticator noinherit;
`;

export const SUPABASE_DEFAULT_GRANTS = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export const SUPABASE_PLATFORM_ROLES = `${SUPABASE_API_ROLES}${SUPABASE_DEFAULT_GRANTS}`;
