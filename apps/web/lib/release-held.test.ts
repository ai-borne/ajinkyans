import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { apiErrors } from "@/content/api";
import { releaseHeldPhoto } from "./release-held.ts";

const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const userId = "11111111-1111-4111-8111-111111111111";

// A stand-in for the signed-in client. It records every table it is asked about and every update it is asked to make.
function fakeClient(
  options: { role?: string | null; roleFails?: boolean; rows?: { id: string }[]; updateFails?: boolean; captainReview?: unknown; flagFails?: boolean } = {},
) {
  const tables: string[] = [];
  const functions: string[] = [];
  const updates: unknown[] = [];
  const client = {
    rpc: async (name: string) => {
      functions.push(name);
      if (options.flagFails) throw new Error("network");
      return { data: options.captainReview ?? false, error: null };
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

describe("releasing a held photograph with captain review on", () => {
  it("lets an admin release it", async () => {
    const fake = fakeClient({ role: "admin", captainReview: true });
    assert.deepEqual(await release(fake), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("lets a captain release it", async () => {
    const fake = fakeClient({ role: "captain", captainReview: true });
    assert.deepEqual(await release(fake), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("still refuses an alumnus, and makes no update", async () => {
    const fake = fakeClient({ role: "alumnus", captainReview: true });
    assert.deepEqual(await release(fake), { ok: false, status: 403, error: apiErrors.cannotAllow });
    assert.deepEqual(fake.updates, []);
  });
});

describe("releasing a held photograph with captain review off", () => {
  it("lets an admin release it", async () => {
    const fake = fakeClient({ role: "admin" });
    assert.deepEqual(await release(fake), { ok: true });
    assert.deepEqual(fake.updates, [{ moderation_status: "clear" }]);
  });

  it("refuses a captain with the same sentence as any other refusal, and makes no update at all", async () => {
    const fake = fakeClient({ role: "captain" });
    assert.deepEqual(await release(fake), { ok: false, status: 403, error: apiErrors.cannotAllow });
    assert.deepEqual(fake.updates, []);
    assert.equal(fake.tables.includes("photos"), false, "the photographs table was never touched");
  });

  it("refuses an alumnus", async () => {
    const fake = fakeClient({ role: "alumnus" });
    assert.equal((await release(fake)).ok, false);
    assert.deepEqual(fake.updates, []);
  });
});

describe("failing closed", () => {
  it("refuses, and updates nothing, when the member's role cannot be read", async () => {
    for (const captainReview of [false, true]) {
      for (const fake of [fakeClient({ roleFails: true, captainReview }), fakeClient({ role: null, captainReview })]) {
        assert.equal((await release(fake)).ok, false);
        assert.deepEqual(fake.updates, []);
      }
    }
  });

  it("reads the setting from the database's one function, so it is the same answer the database guard gives", async () => {
    const fake = fakeClient({ role: "admin" });
    await release(fake);
    assert.deepEqual(fake.functions, ["captain_review_enabled"]);
  });

  it("treats an unreadable setting as off: a captain is refused, and an admin is still let through", async () => {
    const captain = fakeClient({ role: "captain", flagFails: true });
    assert.equal((await release(captain)).ok, false);
    assert.deepEqual(captain.updates, []);
    const admin = fakeClient({ role: "admin", flagFails: true });
    assert.deepEqual(await release(admin), { ok: true });
  });

  it("treats a setting that is not a real true as off", async () => {
    for (const odd of ["true", "on", 1, null]) {
      const fake = fakeClient({ role: "captain", captainReview: odd });
      assert.equal((await release(fake)).ok, false, String(odd));
    }
  });

  it("refuses when the database refuses the update or changes no row, as before", async () => {
    for (const fake of [fakeClient({ role: "admin", updateFails: true }), fakeClient({ role: "admin", rows: [] })]) {
      assert.deepEqual(await release(fake), { ok: false, status: 403, error: apiErrors.cannotAllow });
    }
  });
});
