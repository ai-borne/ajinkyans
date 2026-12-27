// The rules of bringing the database back from a weekly backup (scripts/restore-database.ts does it). How to use it: docs/runbooks/restore-database.md.
//
// A backup is not poured into Supabase as it is: Supabase owns half of what is in it, and a new project gives every new table to everybody.
// So the tables, rules and rights come from supabase/migrations, which are tested, and only the rows come from the backup.

/** The Postgres of the live database. An older pg_restore cannot open what it wrote. */
const SERVER_VERSION = 17;
const HOST = /^[a-z0-9-]+\.pooler\.supabase\.com$/;
const PROJECT = /^[a-z]{20}$/;
const MIGRATION = /^\d{14}$/;

type Asked = { backup: string; host: string; project: string; appliedAfter: string | null };

export const databaseRestoreUsage =
  "Options: --backup=<the .dump.gpg file> --host=<the new project's session pooler host> --project=<the new project's ref>, and if a migration was applied after the backup was made, --applied-after=<its 14 digits>.";

export function parseDatabaseRestoreArgs(argv: readonly string[]): ({ ok: true } & Asked) | { ok: false; message: string } {
  const refused = { ok: false, message: databaseRestoreUsage } as const;
  const asked: Partial<Asked> = {};
  // pnpm passes on the lone -- that separates its own options from the script's.
  for (const option of argv[0] === "--" ? argv.slice(1) : argv) {
    const [name, value] = option.split("=", 2);
    if (name === "--backup" && value) asked.backup = value;
    else if (name === "--host" && value && HOST.test(value)) asked.host = value;
    else if (name === "--project" && value && PROJECT.test(value)) asked.project = value;
    else if (name === "--applied-after" && value && MIGRATION.test(value)) asked.appliedAfter = value;
    else return refused;
  }
  const { backup, host, project, appliedAfter = null } = asked;
  return backup && host && project ? { ok: true, backup, host, project, appliedAfter } : refused;
}

export function tooOld(version: string): boolean {
  return !(Number(/\(PostgreSQL\) (\d+)/.exec(version)?.[1]) >= SERVER_VERSION);
}

export const EMPTY_ONLY = `do $$ begin
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') or exists (select 1 from auth.users) then
    raise exception 'This database is not empty. Nothing was changed. Restore into a new project only.';
  end if;
end $$;`;

/** Rows go in as they were: no trigger runs, and the rows a migration put there make way for the backup's. */
export const LOAD_AS_COPY = `set session_replication_role = replica;
do $$ begin
  execute (select 'truncate ' || string_agg(format('public.%I', relname), ', ') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r');
end $$;`;

// pg_restore empties the search path for the session; the migrations after it expect the usual one.
export const LOAD_DONE = `reset session_replication_role;
reset search_path;`;

type Parts = { migrations: readonly string[]; appliedAfter: string | null; read: (name: string) => string; data: readonly string[]; check: string };

/** Everything the restore runs, in order. It is run as one transaction, so it happens whole or not at all. */
export function restoreScript({ migrations, appliedAfter, read, data, check }: Parts): string[] {
  const first = appliedAfter === null ? migrations.length : migrations.findIndex((name) => name.startsWith(appliedAfter));
  if (first < 0) throw new Error(`There is no migration ${appliedAfter} in supabase/migrations.`);
  return [EMPTY_ONLY, ...migrations.slice(0, first).map(read), LOAD_AS_COPY, ...data, LOAD_DONE, ...migrations.slice(first).map(read), check];
}
