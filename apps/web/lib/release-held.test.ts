import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { releaseHeldPhoto } from "./release-held.ts";

const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const userId = "11111111-1111-4111-8111-111111111111";

// A stand-in for the signed-in client. It records every table it is asked about and every update it is asked to make.
function fakeClient(
  options: { role?: string | null; roleFails?: boolean; rows?: { id: string }[]; updateFails?: boolean } = {},
) {
  const tables: string[] = [];
  const functions: string[] = [];
  const updates: unknown[] = [];
  const client = {
    rpc: async (name: string) => {
      functions.push(name);
      return { data: null, error: null };
    },
    from(table: string) {
      tables.push(table);
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () =>
                options.roleFails
                  ? { data: null, error: { message: "denied" } }
                  : { data: options.role == null ? null : { role: options.role }, error: null },
            }),
          }),
        };
      }
      return {
        update: (values: unknown) => {
          updates.push(values);
          return {
            eq: () => ({
              select: async () =>
                options.updateFails ? { data: null, error: { message: "denied" } } : { data: options.rows ?? [{ id: photoId }], error: null },
            }),
          };
        },
      };
    },
  };
  return { client: client as never, tables, updates, functions };
}

function release(fake: ReturnType<typeof fakeClient>) {
  return releaseHeldPhoto({ client: fake.client, userId, photoId });
}

const nonAdmins = [...profileRoles.filter((value) => value !== "admin"), "", "founder"];

describe("releasing a held photograph", () => {
  it("lets an admin release it", async () => {
    const fake = fakeClient({ role: "admin" });
    assert.deepEqual(await release(fake), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("refuses every other role with the same sentence, and never touches the photographs table", async () => {
    for (const role of nonAdmins) {
      const fake = fakeClient({ role });
      assert.deepEqual(await release(fake), { ok: false, status: 403, error: apiErrors.cannotAllow }, role);
      assert.deepEqual(fake.updates, [], role);
      assert.equal(fake.tables.includes("photos"), false, role);
    }
  });

  it("asks the database for no setting: the role alone decides", async () => {
    const fake = fakeClient({ role: "admin" });
    await release(fake);
    assert.deepEqual(fake.functions, []);
  });
});

describe("failing closed", () => {
  it("refuses, and updates nothing, when the member's role cannot be read", async () => {
    for (const fake of [fakeClient({ roleFails: true }), fakeClient({ role: null })]) {
      assert.equal((await release(fake)).ok, false);
      assert.deepEqual(fake.updates, []);
    }
  });

  it("refuses when the database refuses the update or changes no row, as before", async () => {
    for (const fake of [fakeClient({ role: "admin", updateFails: true }), fakeClient({ role: "admin", rows: [] })]) {
      assert.deepEqual(await release(fake), { ok: false, status: 403, error: apiErrors.cannotAllow });
    }
  });
});
