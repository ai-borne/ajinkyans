import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_ROLES } from "./base-table-rights";
import { openChainDb } from "./definer-chain-fixture";

// Supabase's API (PostgREST) adds a table's primary key to whatever a write is asked to hand back, whether or not the app named
// it. A role that may write to a table and not read its key gets "permission denied" for the whole write as soon as the app adds
// .select() to it, and a test that writes its own SQL does not notice. So after every migration, a role that writes can read the key.
type Gap = { table: string; role: string; unreadable: string };

/** Tables written without ever asking for the rows back, and why their key stays unreadable. */
const NEVER_HANDED_BACK: readonly Gap[] = [
  // A family-link guess is noted and removed by the server, which never looks at the row (apps/web/lib/family-entry.ts).
  { table: "glance_guesses", role: "service_role", unreadable: "id" },
];

const gapsSql = `
  select c.relname::text as "table", r.role, string_agg(a.attname::text, ',' order by a.attname) as unreadable
  from pg_class c
  join pg_index i on i.indrelid = c.oid and i.indisprimary
  join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
  cross join unnest($1::text[]) as r(role)
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    and (has_any_column_privilege(r.role, c.oid, 'insert') or has_any_column_privilege(r.role, c.oid, 'update') or has_table_privilege(r.role, c.oid, 'delete'))
    and not has_column_privilege(r.role, c.oid, a.attnum, 'select')
  group by 1, 2 order by 1, 2`;

let db: PGlite;
const gaps = async () => (await db.query<Gap>(gapsSql, [[...API_ROLES]])).rows;

beforeAll(async () => {
  db = await openChainDb();
}, 120_000);
afterAll(async () => {
  await db.close();
});

describe("a role that may write to a table", () => {
  it("may read its primary key, so the API can hand back what was written", async () => {
    expect(await gaps()).toEqual(NEVER_HANDED_BACK);
  });

  it("is found out when it cannot", async () => {
    await db.exec("begin");
    try {
      await db.exec(`create table public.made_up (id int primary key, words text);
        revoke all on public.made_up from anon, authenticated, service_role; grant select (words), insert (words) on public.made_up to authenticated`);
      expect(await gaps()).toContainEqual({ table: "made_up", role: "authenticated", unreadable: "id" });
    } finally {
      await db.exec("rollback");
    }
  });
});
