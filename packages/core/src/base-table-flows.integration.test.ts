import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MEMBER_FLOWS, REFUSED, SERVER_FLOWS } from "./base-table-flows-fixture";
import { baseRightsUp, expectedOutcome, openBaseRightsWorld, refusalOf, runFlow } from "./base-table-rights-fixture";

// Nothing the app does today may break: every flow that reads or writes the five oldest tables works the same before
// and after only the needed rights remain. What no flow does is refused for lack of a right once they do.
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([1, 2].map(() => openBaseRightsWorld({ migrated: false })));
  await after.exec(baseRightsUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

const worlds = () => ({ before, after });

describe.each(["before", "after"] as const)("members' flows, %s the migration", (when) => {
  it.each(MEMBER_FLOWS.map((flow) => [flow.name, flow] as const))("%s", async (_, flow) => {
    expect(await runFlow(worlds()[when], flow)).toEqual(expectedOutcome(flow));
  });
});

describe.each(["before", "after"] as const)("the server's and visitors' flows, %s the migration", (when) => {
  it.each(SERVER_FLOWS.map((flow) => [flow.name, flow] as const))("%s", async (_, flow) => {
    expect(await runFlow(worlds()[when], flow)).toEqual(expectedOutcome(flow));
  });
});

describe("after the migration", () => {
  it.each(REFUSED.map((refused) => [refused.as, refused.sql] as const))("%s may not: %s", async (actor, sql) => {
    expect(await refusalOf(after, actor, sql)).toBe("42501");
  });
});
