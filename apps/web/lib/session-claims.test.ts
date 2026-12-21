import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { identityFromClaims, readSessionIdentity, verifySessionIdentity } from "./session-claims.ts";

const ID = "0b0e8b2c-0000-4000-8000-000000000001";

const claims = {
  sub: ID,
  role: "authenticated",
  aud: "authenticated",
  email: "member@example.test",
  user_metadata: { full_name: "A Member" },
};

describe("identityFromClaims", () => {
  it("reads the member's id, email and sign-in profile from verified claims", () => {
    assert.deepEqual(identityFromClaims(claims), {
      userId: ID,
      email: "member@example.test",
      metadata: { full_name: "A Member" },
    });
  });

  it("allows a missing email and missing metadata", () => {
    assert.deepEqual(identityFromClaims({ sub: ID, role: "authenticated", aud: "authenticated" }), {
      userId: ID,
      email: null,
      metadata: {},
    });
  });

  it("refuses the project's own anon and service keys, which are validly signed but belong to no member", () => {
    assert.equal(identityFromClaims({ role: "anon", iss: "supabase" }), null);
    assert.equal(identityFromClaims({ role: "service_role", iss: "supabase" }), null);
  });

  it("refuses claims for another role or audience, or with an id that is not a UUID", () => {
    assert.equal(identityFromClaims({ ...claims, role: "anon" }), null);
    assert.equal(identityFromClaims({ ...claims, aud: "somewhere-else" }), null);
    assert.equal(identityFromClaims({ ...claims, sub: "not-a-uuid" }), null);
    assert.equal(identityFromClaims({ ...claims, sub: 42 }), null);
  });

  it("refuses anything that is not an object", () => {
    for (const value of [null, undefined, "token", 5, []]) assert.equal(identityFromClaims(value), null);
  });

  it("drops an email or metadata of the wrong type instead of passing it on", () => {
    const identity = identityFromClaims({ ...claims, email: 7, user_metadata: "x" });
    assert.equal(identity?.email, null);
    assert.deepEqual(identity?.metadata, {});
  });
});

describe("readSessionIdentity (checked on this server, no call to the sign-in service)", () => {
  it("returns the identity when the claims check passes", async () => {
    const auth = { getClaims: async () => ({ data: { claims }, error: null }) };
    assert.equal((await readSessionIdentity(auth))?.userId, ID);
  });

  it("checks the bearer token it is given, and not a stored session, when there is one", async () => {
    let seen: string | undefined = "unset";
    const auth = {
      getClaims: async (token?: string) => {
        seen = token;
        return { data: { claims }, error: null };
      },
    };
    await readSessionIdentity(auth, "the-token");
    assert.equal(seen, "the-token");
  });

  it("treats a failed check, an empty answer and a thrown error all as signed out", async () => {
    assert.equal(await readSessionIdentity({ getClaims: async () => ({ data: null, error: new Error("expired") }) }), null);
    assert.equal(await readSessionIdentity({ getClaims: async () => ({ data: null, error: null }) }), null);
    assert.equal(
      await readSessionIdentity({
        getClaims: async () => {
          throw new Error("keys unreachable");
        },
      }),
      null,
    );
  });
});

describe("verifySessionIdentity (asks the sign-in service, for writes that cannot be undone)", () => {
  const user = { id: ID, email: "member@example.test", user_metadata: { name: "A Member" } };

  it("returns the identity the sign-in service confirms", async () => {
    const auth = { getUser: async () => ({ data: { user }, error: null }) };
    assert.deepEqual(await verifySessionIdentity(auth), {
      userId: ID,
      email: "member@example.test",
      metadata: { name: "A Member" },
    });
  });

  it("passes a bearer token on to the sign-in service", async () => {
    let seen: string | undefined;
    await verifySessionIdentity(
      {
        getUser: async (token?: string) => {
          seen = token;
          return { data: { user }, error: null };
        },
      },
      "the-token",
    );
    assert.equal(seen, "the-token");
  });

  it("returns nothing when the service refuses the session or finds no user", async () => {
    assert.equal(await verifySessionIdentity({ getUser: async () => ({ data: { user: null }, error: new Error("revoked") }) }), null);
    assert.equal(await verifySessionIdentity({ getUser: async () => ({ data: { user: null }, error: null }) }), null);
  });
});
