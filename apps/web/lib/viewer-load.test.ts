import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SESSION_ENDED_CODE, type Database } from "@ajinkyans/core";
import { SHOWN_NOTICE_KINDS } from "./notice-kinds.ts";
import { loadViewer } from "./viewer-load.ts";

const ID = "0b0e8b2c-0000-4000-8000-000000000001";
const claims = { sub: ID, role: "authenticated", aud: "authenticated", email: "member@example.test", user_metadata: { full_name: "Asha  Rao" } };
const profile = {
  id: ID,
  username: "Asha",
  school_number: "1204",
  joining_year: 1994,
  passout_year: 2001,
  junior_house: null,
  senior_house: null,
  girls_hostel: false,
  city: null,
  profession: null,
  status: "vouched",
  role: "alumnus",
  created_at: "2026-12-01T10:00:00+00:00",
  updated_at: "2026-12-02T10:00:00+00:00",
};

// Signed in or not, and what the database answers. Any table read fails the test: the viewer is one call.
function fake(options: { claims?: unknown; context?: unknown; flag?: unknown; ended?: boolean }) {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    auth: { getClaims: async () => ({ data: options.claims ? { claims: options.claims } : null, error: null }) },
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      if (options.ended) return { data: null, error: { code: SESSION_ENDED_CODE } };
      if (fn === "viewer_context") return { data: options.context ?? null, error: null };
      if (fn === "vouching_enabled") return { data: options.flag ?? true, error: null };
      throw new Error(`unexpected call ${fn}`);
    },
    from: () => {
      throw new Error("the viewer reads no table");
    },
  } as unknown as SupabaseClient<Database>;
  return { client, calls };
}

describe("loadViewer", () => {
  it("reads the profile, the vouching flag and the unread count in one call after the session check", async () => {
    const { client, calls } = fake({ claims, context: [{ profile, vouching: false, unread: 4 }] });
    const viewer = await loadViewer(client);
    assert.deepEqual(calls, [{ fn: "viewer_context", args: { p_kinds: SHOWN_NOTICE_KINDS } }]);
    assert.equal(viewer.userId, ID);
    assert.equal(viewer.email, "member@example.test");
    assert.equal(viewer.profile?.username, "Asha");
    assert.equal(viewer.vouchingEnabled, false);
    assert.equal(viewer.unread, 4);
    assert.equal(viewer.suggestedName, "Asha Rao");
  });

  it("is signed in with no profile for someone who has not made one, and still has the flag and no notices", async () => {
    const { client } = fake({ claims, context: [{ profile: null, vouching: true, unread: 0 }] });
    const viewer = await loadViewer(client);
    assert.equal(viewer.userId, ID);
    assert.equal(viewer.profile, null);
    assert.equal(viewer.unread, 0);
  });

  it("asks only for the vouching flag when nobody is signed in, and has no profile and no notices", async () => {
    const { client, calls } = fake({ claims: null, flag: false });
    const viewer = await loadViewer(client);
    assert.deepEqual(calls, [{ fn: "vouching_enabled", args: undefined }]);
    assert.deepEqual(viewer, { userId: null, email: null, profile: null, vouchingEnabled: false, unread: 0, suggestedName: null, signIns: [] });
  });

  it("is signed out once the session has ended on the server, whatever time is left on the pass", async () => {
    const viewer = await loadViewer(fake({ claims, context: [{ profile, vouching: false, unread: 4 }], ended: true }).client);
    assert.deepEqual([viewer.userId, viewer.email, viewer.profile], [null, null, null]);
  });
});
