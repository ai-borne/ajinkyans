import { describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "./constants";
import type { CoreClient } from "./queries";
import { SESSION_ENDED_CODE } from "./database-refusals";
import { fetchViewerContext, readProfile } from "./viewer-context";

const profile = {
  id: "11111111-1111-4111-8111-111111111111",
  username: "Ravi",
  school_number: "1204",
  joining_year: 1994,
  passout_year: 2001,
  junior_house: null,
  senior_house: "karve",
  girls_hostel: false,
  city: null,
  profession: null,
  status: "vouched",
  role: "alumnus",
  created_at: "2026-12-01T10:00:00+00:00",
  updated_at: "2026-12-02T10:00:00+00:00",
};
const kinds = [NOTICE_KINDS.tag, NOTICE_KINDS.like];

// Records every function call and answers with what it is given. Reading any table fails the test: it is one call.
function fake(answer: { data?: unknown; error?: unknown } | "throws") {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      if (answer === "throws") return Promise.reject(new Error("network"));
      return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
    },
    from: () => {
      throw new Error("the member's context reads no table: it is one call");
    },
  } as unknown as CoreClient;
  return { client, calls };
}

describe("fetchViewerContext", () => {
  it("asks viewer_context once, for the kinds the bell shows, and nothing else", async () => {
    const { client, calls } = fake({ data: [{ profile, vouching: true, unread: 3 }] });
    expect(await fetchViewerContext(client, kinds)).toEqual({ profile, vouchingEnabled: true, unread: 3 });
    expect(calls).toEqual([{ fn: "viewer_context", args: { p_kinds: kinds } }]);
  });

  it("gives no profile to someone who has not made one yet, and still the flag and a count", async () => {
    const { client } = fake({ data: [{ profile: null, vouching: false, unread: 0 }] });
    expect(await fetchViewerContext(client, kinds)).toEqual({ profile: null, vouchingEnabled: false, unread: 0 });
  });

  it("reads the flag the way the app always has: on unless the database says it is off", async () => {
    expect((await fetchViewerContext(fake({ data: [{ profile: null, vouching: null, unread: 0 }] }).client, kinds))?.vouchingEnabled).toBe(true);
  });

  it("counts nothing that is not a whole number of notices", async () => {
    for (const unread of [-1, 1.5, "3", null, Number.NaN]) {
      expect((await fetchViewerContext(fake({ data: [{ profile, vouching: true, unread }] }).client, kinds))?.unread).toBe(0);
    }
  });

  it("is nobody when the database says that the session has ended, so a signed-out member is never taken for a new one", async () => {
    expect(await fetchViewerContext(fake({ error: { code: SESSION_ENDED_CODE } }).client, kinds)).toBeNull();
  });

  it("falls back to no profile, no notices and vouching on when the call fails, as it did when its reads failed", async () => {
    for (const answer of [{ error: { message: "denied" } }, { data: [] }, { data: null }, "throws"] as const) {
      expect(await fetchViewerContext(fake(answer).client, kinds)).toEqual({ profile: null, vouchingEnabled: true, unread: 0 });
    }
  });
});

describe("readProfile", () => {
  it("accepts a whole profile row", () => {
    expect(readProfile(profile)).toEqual(profile);
  });

  it("is null for anything that is not one: nothing, text, or a row missing what every screen relies on", () => {
    for (const bad of [null, undefined, "x", 5, [], {}, { ...profile, id: 7 }, { ...profile, username: null }, { ...profile, status: "owner" }, { ...profile, role: "root" }, { ...profile, passout_year: "2001" }]) {
      expect(readProfile(bad)).toBeNull();
    }
  });
});
