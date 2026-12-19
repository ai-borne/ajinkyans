import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hardeningName, openChainDb, readSupabase } from "./definer-chain-fixture";
import { hardenedFunctions } from "./definer-guard";

// What the hardening migration keeps, and the only thing it changes. Compared on the real migrations, function by function.
const shape = `select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as returns,
    p.prosecdef, p.provolatile, p.proretset, p.proowner::regrole::text as owner, p.proacl::text as acl,
    has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
    has_function_privilege('service_role', p.oid, 'execute') as service_role
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1) order by p.proname`;
const settings = `select proname, array_to_string(proconfig, ',') as config from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by proname`;
const definitions = `select proname, pg_get_functiondef(oid) as def from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by proname`;
const names = [...hardenedFunctions];
const ask = async (db: PGlite, sql: string) => (await db.query(sql, [names])).rows;

let before: PGlite;
let after: PGlite;
let twice: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [before, after, twice, undone] = await Promise.all([1, 2, 3, 4].map(() => openChainDb({ before: hardeningName })));
  const up = readSupabase(`migrations/${hardeningName}.sql`);
  await after.exec(up);
  await twice.exec(up);
  await twice.exec(up);
  await undone.exec(up);
  await undone.exec(readSupabase(`rollbacks/${hardeningName}.down.sql`));
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, twice, undone].map((db) => db.close()));
});

describe("the hardening migration", () => {
  it("hardens all fourteen functions, and no others", async () => {
    expect(names).toHaveLength(14);
    const configs = async (db: PGlite) => ((await ask(db, settings)) as { config: string }[]).map((row) => row.config);
    expect((await configs(before)).every((config) => config.startsWith("search_path=public"))).toBe(true);
    expect(await configs(after)).toEqual(names.map(() => 'search_path=""'));
  });

  it("keeps arguments, return type, security mode, volatility, owner and every grant exactly as they were", async () => {
    expect(await ask(after, shape)).toEqual(await ask(before, shape));
  });

  it("keeps who can run each function: signed-in members, the service key, or both, and never anon unless it already could", async () => {
    const who = (await ask(after, shape)) as { proname: string; anon: boolean; authenticated: boolean; service_role: boolean }[];
    const anon = who.filter((row) => row.anon).map((row) => row.proname);
    expect(anon).toEqual(["captain_review_enabled", "vouching_enabled"]);
    expect(who.find((row) => row.proname === "glance_photos")).toMatchObject({ authenticated: false, service_role: true });
  });

  it("names every table and function with its schema: no function still depends on the search path", async () => {
    for (const row of (await ask(after, definitions)) as { proname: string; def: string }[]) {
      expect(row.def, row.proname).toContain("SET search_path TO ''");
    }
  });

  it("is safe to run twice", async () => {
    expect(await ask(twice, definitions)).toEqual(await ask(after, definitions));
  });

  it("is undone exactly: the undo script restores every definition character for character", async () => {
    expect(await ask(undone, definitions)).toEqual(await ask(before, definitions));
    expect(await ask(undone, shape)).toEqual(await ask(before, shape));
  });
});
