import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addLink,
  asAnon,
  asMember,
  asService,
  hashFor,
  headerSql,
  listedSql,
  openShareWorld,
  people,
  shareFunctions,
  shareHelper,
  shots,
} from "./share-links-fixture";

// Who may touch share links. Like the whole-archive family link, nobody but the server's own client may: not a signed-out
// visitor, not any signed-in member (pending, vouched, uploader or admin). Members will ask for and revoke links through
// the server in Phase 11, which checks who they are first.
let db: PGlite;
const hash = hashFor(1);
const members = { pending: people.pending, vouched: people.mira, uploader: people.ravi, admin: people.admin };

beforeAll(async () => {
  db = await openShareWorld({ migrated: true });
  await addLink(db, { hash, by: people.ravi, kind: "archive" });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

const tableStatements = [
  `select * from public.share_links`,
  `insert into public.share_links (token_hash, created_by, kind) values ('${hashFor(2)}', '${people.mira}', 'archive')`,
  `update public.share_links set revoked_at = now()`,
  `delete from public.share_links`,
];
const functionStatements = [listedSql, headerSql];

describe("a signed-out visitor", () => {
  it("cannot read or write the table, or call either function", async () => {
    for (const sql of tableStatements) await expect(asAnon(db, sql)).rejects.toMatchObject({ code: "42501" });
    for (const sql of functionStatements) await expect(asAnon(db, sql, [hash])).rejects.toMatchObject({ code: "42501" });
  });
});

describe("every kind of signed-in member", () => {
  it("cannot read or write the table, or call either function, even the sharer and an admin", async () => {
    for (const who of Object.values(members)) {
      for (const sql of tableStatements) await expect(asMember(db, who, sql)).rejects.toMatchObject({ code: "42501" });
      for (const sql of functionStatements) await expect(asMember(db, who, sql, [hash])).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("the server's own client", () => {
  it("can call both functions with a hash", async () => {
    expect((await asService(db, listedSql, [hash])).rows.length).toBeGreaterThan(0);
    expect((await asService(db, headerSql, [hash])).rows).toHaveLength(1);
  });

  it("may read and add links and set when one was revoked, but never retarget or delete one: revoking is how a link ends", async () => {
    const table = await db.query<{ privilege: string }>(
      `select privilege_type as privilege from information_schema.role_table_grants
       where table_schema = 'public' and table_name = 'share_links' and grantee = 'service_role' order by 1`,
    );
    expect(table.rows.map((row) => row.privilege)).toEqual(["INSERT", "SELECT"]);
    const updatable = await db.query<{ column_name: string }>(
      `select column_name from information_schema.column_privileges
       where table_schema = 'public' and table_name = 'share_links' and grantee = 'service_role' and privilege_type = 'UPDATE'`,
    );
    expect(updatable.rows.map((row) => row.column_name)).toEqual(["revoked_at"]);
    await expect(asService(db, `update public.share_links set kind = 'photo'`)).rejects.toMatchObject({ code: "42501" });
    await expect(asService(db, `delete from public.share_links`)).rejects.toMatchObject({ code: "42501" });
  });
});

describe("the grants, exactly as written", () => {
  it("give anon and authenticated nothing on the table, and keep row security on and forced with no rules", async () => {
    const { rows } = await db.query<{ grantee: string }>(
      `select distinct grantee from information_schema.role_table_grants
       where table_schema = 'public' and table_name = 'share_links' and grantee in ('anon', 'authenticated', 'public')`,
    );
    expect(rows).toEqual([]);
    const security = await db.query(
      `select relrowsecurity as on, relforcerowsecurity as forced,
              (select count(*)::int from pg_policy where polrelid = c.oid) as rules
       from pg_class c where oid = 'public.share_links'::regclass`,
    );
    expect(security.rows).toEqual([{ on: true, forced: true, rules: 0 }]);
  });

  it("let only the service role run the two functions, both as owner with an empty search_path", async () => {
    const { rows } = await db.query(
      `select proname, prosecdef, proconfig,
              has_function_privilege('service_role', oid, 'execute') as service,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon
       from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by proname collate "C"`,
      [[...shareFunctions]],
    );
    expect(rows).toEqual(
      shareFunctions.map((proname) => ({
        proname, prosecdef: true, proconfig: ['search_path=""'], service: true, member: false, anon: false,
      })),
    );
  });

  it("let nobody call the private live-link rule directly, not even the service role", async () => {
    const { rows } = await db.query(
      `select has_function_privilege('service_role', oid, 'execute') as service,
              has_function_privilege('authenticated', oid, 'execute') as member,
              has_function_privilege('anon', oid, 'execute') as anon, prosecdef, proconfig
       from pg_proc where oid = $1::regprocedure`,
      [`public.${shareHelper}(text)`],
    );
    expect(rows).toEqual([{ service: false, member: false, anon: false, prosecdef: false, proconfig: ['search_path=""'] }]);
  });

  it("leave the whole-archive family link as it was: the server still lists it", async () => {
    const { rows } = await asService<{ id: string }>(db, `select id from public.glance_photos($1)`, ["fe".repeat(32)]);
    expect(rows.map((row) => row.id)).toContain(shots.raviNew);
  });
});
