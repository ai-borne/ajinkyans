import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hardeningName, openChainDb, readSupabase } from "./definer-chain-fixture";
import { observe, seedBase } from "./definer-harness";
import * as activity from "./definer-scenarios-activity";
import * as membership from "./definer-scenarios-membership";

// Hardening search_path on definer functions. Three databases are built from the real migrations: before the hardening
// migration, after it, and after it and its undo script. Every function it covers is driven through the same call
// with and without a probe setup in the caller's session.
const probes = [...membership.probes, ...activity.probes];
const parity = [...membership.parity, ...activity.parity];
const label = (s: { name: string; actor: string }, i: number) => `${s.name} as ${s.actor} (${i})`;

let before: PGlite;
let after: PGlite;
let undone: PGlite;

beforeAll(async () => {
  before = await openChainDb({ before: hardeningName });
  after = await openChainDb({ before: hardeningName });
  undone = await openChainDb({ before: hardeningName });
  await after.exec(readSupabase(`migrations/${hardeningName}.sql`));
  await undone.exec(readSupabase(`migrations/${hardeningName}.sql`));
  await undone.exec(readSupabase(`rollbacks/${hardeningName}.down.sql`));
  for (const db of [before, after, undone]) await seedBase(db);
}, 120_000);

afterAll(async () => {
  await Promise.all([before.close(), after.close(), undone.close()]);
});

describe("control: before the migration, the probe setup changes the result of each function", () => {
  probes.forEach((s, i) => {
    it(`${label(s, i)} gives a different result with the probe`, async () => {
      expect(await observe(before, s, true)).not.toEqual(await observe(before, s, false));
    });
  });

  it("covers every function the migration hardens, once or more", () => {
    expect(new Set(probes.map((s) => s.name)).size).toBe(14);
  });
});

describe("after the migration, the probe setup changes nothing", () => {
  probes.forEach((s, i) => {
    it(`${label(s, i)} gives the same result with the probe`, async () => {
      expect(await observe(after, s, true)).toEqual(await observe(after, s, false));
    });
  });
});

describe("after the migration, honest calls behave exactly as before", () => {
  [...parity, ...probes].forEach((s, i) => {
    it(`${label(s, i)}`, async () => {
      const were = await observe(before, s, false);
      const now = await observe(after, s, false);
      expect(now).toEqual(were);
      if (s.expect) expect(now).toMatchObject(s.expect as object);
    });
  });
});

describe("after the undo script, the old behaviour is back", () => {
  probes.forEach((s, i) => {
    it(`${label(s, i)} behaves as it did before the migration`, async () => {
      expect(await observe(undone, s, true)).toEqual(await observe(before, s, true));
    });
  });
});
