import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { apiErrors } from "@/content/api";
import { releaseHeldPhoto } from "./release-held.ts";

const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const userId = "11111111-1111-4111-8111-111111111111";

// A stand-in for the signed-in client. It records every table it is asked about and every update it is asked to make.
function fakeClient(options: { role?: string | null; roleFails?: boolean; rows?: { id: string }[]; updateFails?: boolean } = {}) {
  const tables: string[] = [];
  const updates: unknown[] = [];
  const client = {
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
  return { client: client as never, tables, updates };
}

function release(fake: ReturnType<typeof fakeClient>, captainReview: boolean) {
  return releaseHeldPhoto({ client: fake.client, userId, photoId, captainReview });
}

describe("releasing a held photograph with captain review on", () => {
  it("lets an admin release it", async () => {
    const fake = fakeClient({ role: "admin" });
    assert.deepEqual(await release(fake, true), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("lets a captain release it", async () => {
    const fake = fakeClient({ role: "captain" });
    assert.deepEqual(await release(fake, true), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("still refuses an alumnus, and makes no update", async () => {
    const fake = fakeClient({ role: "alumnus" });
    assert.deepEqual(await release(fake, true), { ok: false, status: 403, error: apiErrors.cannotAllow });
    assert.deepEqual(fake.updates, []);
  });
});

describe("releasing a held photograph with captain review off", () => {
  it("lets an admin release it", async () => {
    const fake = fakeClient({ role: "admin" });
    assert.deepEqual(await release(fake, false), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("refuses a captain with the same sentence as any other refusal, and makes no update at all", async () => {
    const fake = fakeClient({ role: "captain" });
    assert.deepEqual(await release(fake, false), { ok: false, status: 403, error: apiErrors.cannotAllow });
    assert.deepEqual(fake.updates, []);
    assert.equal(fake.tables.includes("photos"), false, "the photographs table was never touched");
  });

  it("refuses an alumnus", async () => {
    const fake = fakeClient({ role: "alumnus" });
    assert.equal((await release(fake, false)).ok, false);
    assert.deepEqual(fake.updates, []);
  });
});

describe("failing closed", () => {
  it("refuses, and updates nothing, when the member's role cannot be read", async () => {
    for (const captainReview of [false, true]) {
      for (const fake of [fakeClient({ roleFails: true }), fakeClient({ role: null })]) {
        assert.equal((await release(fake, captainReview)).ok, false);
        assert.deepEqual(fake.updates, []);
      }
    }
  });

  it("refuses when the database refuses the update or changes no row, as before", async () => {
    for (const fake of [fakeClient({ role: "admin", updateFails: true }), fakeClient({ role: "admin", rows: [] })]) {
      assert.deepEqual(await release(fake, false), { ok: false, status: 403, error: apiErrors.cannotAllow });
    }
  });
});
