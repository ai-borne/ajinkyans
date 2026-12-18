import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openChainDb } from "./definer-chain-fixture";
import { hardenedFunctions, unsafeDefinersSql } from "./definer-guard";

// The guard: after every migration has run, no security definer function may leave its search_path open. A new
// migration that adds one without a safe setting fails here, in CI, before it can be applied.
let db: PGlite;
const unsafe = async () => (await db.query<{ fn: string }>(unsafeDefinersSql)).rows.map((row) => row.fn);

beforeAll(async () => {
  db = await openChainDb();
}, 120_000);
afterAll(async () => {
  await db.close();
});

describe("every security definer function in the migrations", () => {
  it("has an empty search_path, or one that ends in pg_temp", async () => {
    expect(await unsafe()).toEqual([]);
  });

  it("includes the ones this work hardened, so the guard is looking at real functions", async () => {
    const { rows } = await db.query<{ proname: string }>(
      `select proname from pg_proc p where prosecdef and pronamespace = 'public'::regnamespace`,
    );
    expect(rows.map((row) => row.proname)).toEqual(expect.arrayContaining([...hardenedFunctions, "remove_photo"]));
  });
});

describe("the guard itself", () => {
  const define = async (name: string, config: string, mode = "security definer") => {
    await db.exec(`create function public.${name}() returns int language sql ${mode} ${config} as $$ select 1 $$`);
  };
  const flagged = async (name: string, config: string, mode?: string) => {
    await db.exec("begin");
    try {
      await define(name, config, mode);
      return (await unsafe()).includes(`public.${name}`);
    } finally {
      await db.exec("rollback");
    }
  };

  it("flags a definer function with no setting, with public, or with pg_temp first", async () => {
    expect(await flagged("g_none", "")).toBe(true);
    expect(await flagged("g_public", "set search_path = public")).toBe(true);
    expect(await flagged("g_public_auth", "set search_path = public, auth")).toBe(true);
    expect(await flagged("g_temp_first", "set search_path = pg_temp, public")).toBe(true);
    expect(await flagged("g_other_setting", "set work_mem = '4MB'")).toBe(true);
  });

  it("accepts an empty search_path, or one that ends in pg_temp", async () => {
    expect(await flagged("g_empty", "set search_path = ''")).toBe(false);
    expect(await flagged("g_temp_last", "set search_path = public, pg_temp")).toBe(false);
    expect(await flagged("g_catalog_temp", "set search_path = pg_catalog, pg_temp")).toBe(false);
  });

  it("leaves a function that runs with its caller's rights alone", async () => {
    expect(await flagged("g_invoker", "set search_path = public", "security invoker")).toBe(false);
  });

  it("looks in every schema, not only public", async () => {
    await db.exec("begin");
    try {
      await db.exec(`create schema private; create function private.g_elsewhere() returns int language sql security definer as $$ select 1 $$`);
      expect(await unsafe()).toContain("private.g_elsewhere");
    } finally {
      await db.exec("rollback");
    }
  });
});
