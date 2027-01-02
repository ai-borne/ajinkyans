import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AuthApiError, AuthInvalidJwtError, AuthRetryableFetchError, AuthUnknownError } from "@supabase/supabase-js";
import { SessionNotChecked, appleSubjectOf, googleEmailOf, identityFromClaims, readSessionIdentity, readSignIn, verifySessionIdentity } from "./session-claims.ts";

const ID = "0b0e8b2c-0000-4000-8000-000000000001";

const claims = {
  sub: ID,
  role: "authenticated",
  aud: "authenticated",
  email: "member@example.test",
  user_metadata: { full_name: "A Member" },
  app_metadata: { provider: "google", providers: ["google", "somewhere-else"] },
};

describe("identityFromClaims", () => {
  it("reads the member's id, email and sign-in profile from verified claims", () => {
    assert.deepEqual(identityFromClaims(claims), {
      userId: ID,
      email: "member@example.test",
      metadata: { full_name: "A Member" },
      signIns: ["google"],
    });
  });

  it("allows a missing email and missing metadata", () => {
    assert.deepEqual(identityFromClaims({ sub: ID, role: "authenticated", aud: "authenticated" }), {
      userId: ID,
      email: null,
      metadata: {},
      signIns: [],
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

  it("treats a refused session, an empty answer and a cookie that cannot be read all as signed out", async () => {
    assert.equal(await readSessionIdentity({ getClaims: async () => ({ data: null, error: new AuthInvalidJwtError("expired") }) }), null);
    assert.equal(await readSessionIdentity({ getClaims: async () => ({ data: null, error: null }) }), null);
    assert.equal(
      await readSessionIdentity({
        getClaims: async () => {
          throw new SyntaxError("not JSON");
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
      signIns: [],
      googleEmail: null,
      appleSubject: null,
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

describe("the address Google vouches for (what founder rights rest on)", () => {
  const google = (data: unknown) => [{ provider: "google", identity_data: data }];

  it("is the one in the Google sign-in, in small letters, when Google says it is verified", () => {
    assert.equal(googleEmailOf(google({ email: "Member@Example.test", email_verified: true })), "member@example.test");
  });

  it("is nothing for an address that is not verified, or not said to be", () => {
    for (const verified of [false, undefined, "true", 1]) assert.equal(googleEmailOf(google({ email: "member@example.test", email_verified: verified })), null);
  });

  it("is nothing for an Apple sign-in, whatever address it carries, since Apple does not always verify one", () => {
    assert.equal(googleEmailOf([{ provider: "apple", identity_data: { email: "member@example.test", email_verified: true } }]), null);
  });

  it("is nothing for a letter that only turns into an English one when made small", () => {
    // The Kelvin sign: in small letters it is an ordinary k.
    assert.equal(googleEmailOf(google({ email: "\u212Aaran@example.test", email_verified: true })), null);
  });

  it("is nothing when the sign-ins are missing or not what they should be", () => {
    for (const bad of [undefined, null, "google", [null], google(null), google({ email_verified: true })]) assert.equal(googleEmailOf(bad), null);
  });

  it("never comes from what a member can write themselves", async () => {
    const user = { id: ID, email: "founder@example.test", user_metadata: { email: "founder@example.test", email_verified: true }, identities: [] };
    assert.equal((await verifySessionIdentity({ getUser: async () => ({ data: { user }, error: null }) }))?.googleEmail, null);
  });
});

describe("which Apple account is connected", () => {
  it("is Apple's own id for it, never an address, and nothing when only Google is connected", () => {
    assert.equal(appleSubjectOf([{ provider: "google", identity_data: { sub: "g" } }, { provider: "apple", identity_data: { sub: "001.a", email: "a@b.test" } }]), "001.a");
    assert.equal(appleSubjectOf([{ provider: "google", identity_data: { sub: "g" } }]), null);
    assert.equal(appleSubjectOf(undefined), null);
  });

  it("still counts as connected when its id cannot be read, so an account is never deleted as if there were none", () => {
    assert.equal(appleSubjectOf([{ provider: "apple" }]), "");
  });
});

// An answer that means "signed out" wipes what the member's phone keeps, photographs still to be sent included. So a sign-in
// service that is down, busy or out of reach must never be taken for one.
describe("a session that could not be checked", () => {
  const troubles: [string, Error][] = [
    ["no connection", new AuthRetryableFetchError("fetch failed", 0)],
    ["a gateway error", new AuthRetryableFetchError("HTTP 503", 503)],
    ["a fault of the service", new AuthApiError("Database error", 500, "unexpected_failure")],
    ["too many requests", new AuthApiError("Slow down", 429, "over_request_rate_limit")],
    ["an answer that is not the service's own", new AuthUnknownError("Unexpected token <", new SyntaxError())],
  ];
  for (const [name, error] of troubles) {
    it(`is said to be just that, and not signed out: ${name}`, async () => {
      await assert.rejects(readSessionIdentity({ getClaims: async () => ({ data: null, error }) }), SessionNotChecked);
      await assert.rejects(verifySessionIdentity({ getUser: async () => ({ data: { user: null }, error }) }), SessionNotChecked);
      await assert.rejects(readSessionIdentity({ getClaims: () => Promise.reject(error) }), SessionNotChecked);
    });
  }

  it("is not what a session the service refuses is", async () => {
    for (const error of [new AuthApiError("revoked", 403, "session_not_found"), new AuthApiError("bad", 401, "bad_jwt")]) {
      assert.equal(await verifySessionIdentity({ getUser: async () => ({ data: { user: null }, error }) }), null);
    }
  });
});

describe("readSignIn (whose sign-in a token is, also after its time)", () => {
  const signIn = { ...claims, session_id: "0b0e8b2c-0000-4000-8000-000000000002", iat: 1_800_000_000, exp: 1_800_003_600 };
  const authWith = (answer: unknown, asked: unknown[] = []) => ({ getClaims: async (...question: unknown[]) => (asked.push(question), answer as never) });

  it("gives the member, the sign-in and when the token was given, and says that its time may be over", async () => {
    const asked: unknown[] = [];
    assert.deepEqual(await readSignIn(authWith({ data: { claims: signIn }, error: null }, asked), "token"), { memberId: ID, signInId: signIn.session_id, givenAt: 1_800_000_000_000 });
    assert.deepEqual(asked, [["token", { allowExpired: true }]]);
  });

  it("is nobody's when the signature is not the service's own, or anything in it is not as it should be", async () => {
    assert.equal(await readSignIn(authWith({ data: null, error: new AuthInvalidJwtError("no") }), "token"), null);
    for (const wrong of [{ sub: "x" }, { role: "service_role" }, { session_id: undefined }, { session_id: "x" }, { iat: undefined }, { iat: "1" }]) {
      assert.equal(await readSignIn(authWith({ data: { claims: { ...signIn, ...wrong } }, error: null }), "token"), null, JSON.stringify(wrong));
    }
  });

  it("does not know, rather than nobody's, while the service is out of reach", async () => {
    await assert.rejects(readSignIn(authWith({ data: null, error: new AuthRetryableFetchError("down", 503) }), "token"), SessionNotChecked);
  });
});
