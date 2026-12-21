import type { PGlite } from "@electric-sql/pglite";
import { newcomerId } from "./base-table-flows-fixture";
import { openBaseRightsWorld, people } from "./base-table-rights-fixture";
import { readSupabase } from "./definer-chain-fixture";

// Phase 12: the two public counts. The world is the database as it is live (every migration up to and including the
// base table rights, with Supabase's default grants) and the share-link world's members: an admin (1980), Ravi (1998,
// uploads), Mira (2004), Lata (2001), all vouched, and Farid (2012), pending. Two more are added here: Kiran, a former
// batch captain (Phase 4 left every captain a vouched alumnus) in Ravi's batch, so two members share a batch; and Neha,
// pending, alone in 1975, so a batch can exist only through someone still waiting. The newcomer has signed in but has
// no profile yet. `migrated` applies Phase 12.
export const countsName = "20261221120000_public_counts";
export const countsUp = () => readSupabase(`migrations/${countsName}.sql`);
export const countsDown = () => readSupabase(`rollbacks/${countsName}.down.sql`);
export const countsPre = () => readSupabase(`checks/${countsName}.pre.sql`);
export const countsPost = () => readSupabase(`checks/${countsName}.post.sql`);

const id = (n: number) => `00000000-0000-4000-8000-0000000012${String(n).padStart(2, "0")}`;
export const extra = { formerCaptain: id(1), waiting: id(2) };
export const callers = {
  visitor: "anon",
  newcomer: newcomerId,
  pending: people.pending,
  member: people.mira,
  uploader: people.ravi,
  admin: people.admin,
  formerCaptain: extra.formerCaptain,
} as const;
export type Caller = keyof typeof callers;

// What the seeded world must count. Vouching on: the five vouched members, in 1980, 1998 (twice), 2001 and 2004.
// Vouching off: all seven profiles, in six batches. The newcomer has no profile, so is never counted.
export const expected = { vouchingOn: { alumni: 5, batches: 4 }, vouchingOff: { alumni: 7, batches: 6 } };

async function seed(db: PGlite) {
  for (const [who, name, number, passout, status] of [
    [extra.formerCaptain, "Kiran", "5006", 1998, "vouched"],
    [extra.waiting, "Neha", "5007", 1975, "pending"],
  ] as const) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [who, `${name.toLowerCase()}@example.test`]);
    await db.query(
      `insert into public.profiles (id, username, school_number, joining_year, passout_year, status, role)
       values ($1, $2, $3, $4::int - 7, $4::int, $5, 'alumnus')`,
      [who, name, number, passout, status],
    );
  }
}

export async function openCountsWorld(options: { migrated: boolean }) {
  const db = await openBaseRightsWorld({ migrated: true });
  await seed(db);
  if (options.migrated) await db.exec(countsUp());
  return db;
}

export const countsSql = `select * from public.public_counts()`;
export type Counts = { alumni: number; batches: number };

/** Runs one statement as a caller (a visitor, the server, or a member's session) in a transaction that is rolled back. */
export async function runAs<T extends Record<string, unknown>>(db: PGlite, as: Caller | "server", sql: string, setup = "") {
  await db.exec("begin");
  try {
    if (setup) await db.exec(setup);
    const member = as === "server" || as === "visitor" ? "" : callers[as];
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [member]);
    await db.exec(`set local role ${as === "server" ? "service_role" : as === "visitor" ? "anon" : "authenticated"}`);
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}

/** The error code a statement fails with as this caller, or "ran". */
export const refusal = (db: PGlite, as: Caller | "server", sql: string) =>
  runAs(db, as, sql).then(
    () => "ran",
    (error: { code?: string }) => String(error.code),
  );

// Setup run as the owner before a call, inside the same rolled-back transaction.
export const vouching = (on: boolean) => `update public.app_flags set enabled = ${on} where key = 'vouching';`;
// A member's place changes only on the privileged path; the profiles lock refuses anything else.
export const everyonePending = `select set_config('ajinkyans.privileged', '1', true);
  update public.profiles set status = 'pending';`;
export const demote = (who: string) => `select set_config('ajinkyans.privileged', '1', true);
  update public.profiles set status = 'pending' where id = '${who}';`;

// Every right anyone holds on every table, view and sequence in public, table-wide and per column: the migration must
// leave it exactly as it was.
export const everyTableRightSql = `
  select coalesce(json_agg(json_build_object('on', c.relname, 'acl', c.relacl::text,
           'columns', (select json_agg(a.attname || ' ' || a.attacl::text order by a.attname)
                       from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null))
           order by c.relname collate "C"), '[]') as rights
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')`;

// Every function in public with its body and grants, for comparing a database before the migration and after the rollback.
export const everyFunctionSql = `
  select json_agg(json_build_object('fn', oid::regprocedure::text, 'body', md5(prosrc), 'acl', proacl::text)
                  order by oid::regprocedure::text collate "C") as functions
  from pg_proc where pronamespace = 'public'::regnamespace`;

// What public_counts is in the catalogue: who may call it (the owner left out), how it runs, and what it returns.
export const countsShapeSql = `
  select p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
         pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result, p.prosrc as body,
         coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                   from unnest(coalesce(p.proacl, '{}')) r
                   where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
  from pg_proc p where p.oid = to_regprocedure('public.public_counts()')`;

export const exists = async (db: PGlite) =>
  (await db.query<{ there: boolean }>(`select to_regprocedure('public.public_counts()') is not null as there`)).rows[0]?.there;
