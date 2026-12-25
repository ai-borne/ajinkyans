import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { SessionNotChecked, readSessionIdentity } from "./session-claims.ts";

// The real signature check, with a throwaway ES256 key pair standing in for the project's signing key: the same
// algorithm the project's published key set uses (docs/audits/speed-and-flow-audit.md). No network is involved.
const ID = "0b0e8b2c-0000-4000-8000-000000000001";
const KID = "test-key";
const enc = new TextEncoder();

function base64url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof input === "string" ? enc.encode(input) : new Uint8Array(input);
  return Buffer.from(bytes).toString("base64url");
}

async function keyPair() {
  return crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
}

async function sign(privateKey: CryptoKey, payload: Record<string, unknown>, header: Record<string, unknown> = {}) {
  const head = base64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid: KID, ...header }));
  const body = base64url(JSON.stringify(payload));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${base64url(signature)}`;
}

const now = () => Math.floor(Date.now() / 1000);
const memberClaims = (overrides: Record<string, unknown> = {}) => ({
  sub: ID,
  role: "authenticated",
  aud: "authenticated",
  email: "member@example.test",
  exp: now() + 600,
  ...overrides,
});

let right: CryptoKeyPair;
let wrong: CryptoKeyPair;
let jwks: { keys: JsonWebKey[] };

// The sign-in service, which the library asks about a token whose key it does not know. This one refuses them all.
const refuses = async () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 });
const outOfReach = () => Promise.reject(new TypeError("fetch failed"));

function authFor(keys: { keys: JsonWebKey[] }, service: typeof fetch = refuses) {
  const client = createClient("https://example.supabase.co", "anon-key", { global: { fetch: service }, auth: { persistSession: false, autoRefreshToken: false } });
  return { getClaims: (token?: string) => client.auth.getClaims(token, { jwks: keys as never }) };
}

before(async () => {
  right = await keyPair();
  wrong = await keyPair();
  const exported = await crypto.subtle.exportKey("jwk", right.publicKey);
  jwks = { keys: [{ ...exported, kid: KID, alg: "ES256", use: "sig" } as JsonWebKey] };
});

describe("session check on this server, with a real signature", () => {
  it("accepts a session signed by the project's key", async () => {
    const token = await sign(right.privateKey, memberClaims());
    assert.equal((await readSessionIdentity(authFor(jwks), token))?.userId, ID);
  });

  it("rejects a session signed by any other key", async () => {
    const token = await sign(wrong.privateKey, memberClaims());
    assert.equal(await readSessionIdentity(authFor(jwks), token), null);
  });

  it("rejects an expired session", async () => {
    const token = await sign(right.privateKey, memberClaims({ exp: now() - 10 }));
    assert.equal(await readSessionIdentity(authFor(jwks), token), null);
  });

  it("rejects a session whose body was changed after signing", async () => {
    const token = await sign(right.privateKey, memberClaims());
    const [head, , signature] = token.split(".");
    const forged = `${head}.${base64url(JSON.stringify(memberClaims({ sub: "0b0e8b2c-0000-4000-8000-0000000000ff" })))}.${signature}`;
    assert.equal(await readSessionIdentity(authFor(jwks), forged), null);
  });

  it("rejects a token that names no key, or one that is not a token at all", async () => {
    const head = base64url(JSON.stringify({ alg: "ES256", typ: "JWT" }));
    const body = base64url(JSON.stringify(memberClaims()));
    const nameless = `${head}.${body}.AAAA`;
    assert.equal(await readSessionIdentity(authFor(jwks), nameless), null);
    await assert.rejects(readSessionIdentity(authFor(jwks, outOfReach), nameless), SessionNotChecked);
    for (const bad of ["", "abc", "a.b.c", "not.a.token.at.all"]) assert.equal(await readSessionIdentity(authFor(jwks), bad), null, bad);
  });

  it("rejects a validly signed token that belongs to no member, such as one carrying the anon role", async () => {
    const token = await sign(right.privateKey, { role: "anon", iss: "supabase", exp: now() + 600 });
    assert.equal(await readSessionIdentity(authFor(jwks), token), null);
  });
});
