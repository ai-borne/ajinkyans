import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { describe, it } from "node:test";
import { APPLE_SUBJECT, appleSeconds, fakeApple, signedToken } from "./apple-fixtures.ts";
import { AppleProblem, appleSignInAddress, exchangeAppleCode, revokeAppleToken, subjectOf } from "./apple-token.ts";

const now = appleSeconds * 1000;
const returnTo = "https://ajinkyans.com/auth/apple/callback";

describe("the address a member is sent to at Apple", () => {
  it("is Apple's own, for our website's id, back to one exact address, with a state and a nonce, asking for no name or email", () => {
    const url = new URL(appleSignInAddress({ returnTo, state: "s", nonce: "n" }));
    assert.equal(url.origin + url.pathname, "https://appleid.apple.com/auth/authorize");
    assert.deepEqual(Object.fromEntries(url.searchParams), { client_id: "com.ajinkyans.app.web", redirect_uri: returnTo, response_type: "code", state: "s", nonce: "n" });
  });
});

describe("who an Apple token is about", () => {
  const read = (token: string, apple = fakeApple()) => subjectOf(token, { nonce: "the-nonce", now, fetcher: apple.world.fetcher });
  const refuses = (promise: Promise<string>, why: string) => assert.rejects(promise, (error) => error instanceof AppleProblem && error.step === "token", why);

  it("is read from one that Apple signed for our website, just now, for this very request", async () => {
    const apple = fakeApple();
    assert.equal(await read(signedToken(apple.trueClaims, { key: apple.privateKey }), apple), APPLE_SUBJECT);
  });

  it("is refused for another app, another issuer, one that has run out, one from the future and another request's nonce", async () => {
    const apple = fakeApple();
    const wrong = {
      "another app": { aud: "com.someone.else" },
      "our app among others": { aud: ["com.ajinkyans.app.web", "com.someone.else"] },
      "another issuer": { iss: "https://appleid.apple.com.evil.test" },
      "run out": { exp: appleSeconds - 1 },
      "no end": { exp: undefined },
      "from the future": { iat: appleSeconds + 3600 },
      "replayed from another request": { nonce: "an-older-nonce" },
      "no nonce": { nonce: undefined },
      "nobody": { sub: "" },
    };
    for (const [why, change] of Object.entries(wrong)) await refuses(read(signedToken({ ...apple.trueClaims, ...change }, { key: apple.privateKey }), apple), why);
  });

  it("is refused when somebody else signed it, when nobody did, and when it was changed after signing", async () => {
    const apple = fakeApple();
    const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const good = signedToken(apple.trueClaims, { key: apple.privateKey });
    const [header, , signature] = good.split(".");
    const changed = Buffer.from(JSON.stringify({ ...apple.trueClaims, sub: "someone-else" })).toString("base64url");
    const unsigned = `${Buffer.from(JSON.stringify({ alg: "none", kid: "apple-1" })).toString("base64url")}.${good.split(".")[1]}.`;
    await refuses(read(signedToken(apple.trueClaims, { key: stranger }), apple), "a stranger's key");
    await refuses(read(signedToken(apple.trueClaims, { key: stranger, header: { kid: "unknown" } }), apple), "a key Apple does not have");
    await refuses(read(signedToken(apple.trueClaims, { key: apple.privateKey, header: { alg: "HS256" } }), apple), "another way of signing");
    await refuses(read(`${header}.${changed}.${signature}`, apple), "changed");
    await refuses(read(unsigned, apple), "unsigned");
    for (const nonsense of ["", "a.b.c", "a", "...."]) await refuses(read(nonsense, apple), nonsense);
  });
});

describe("trading Apple's code, and switching the sign-in off", () => {
  it("sends the code with our secret in the body, never in an address, and gives back the lasting token", async () => {
    const { world, asked } = fakeApple();
    const { idToken, token } = await exchangeAppleCode({ code: "one-time", secret: "our-secret", returnTo }, world.fetcher);
    assert.equal(token, "made-up-refresh");
    assert.equal(idToken.split(".").length, 3);
    await revokeAppleToken({ token, secret: "our-secret" }, world.fetcher);
    assert.deepEqual(asked, [
      { path: "/auth/token", form: { client_id: "com.ajinkyans.app.web", client_secret: "our-secret", code: "one-time", grant_type: "authorization_code", redirect_uri: returnTo } },
      { path: "/auth/revoke", form: { client_id: "com.ajinkyans.app.web", client_secret: "our-secret", token: "made-up-refresh", token_type_hint: "refresh_token" } },
    ]);
  });

  it("says which step failed and Apple's own short code, and never what was sent", async () => {
    const { world } = fakeApple();
    world.instead["/auth/token"] = () => Response.json({ error: "invalid_grant" }, { status: 400 });
    world.instead["/auth/revoke"] = () => Promise.reject(new TypeError("fetch failed"));
    await assert.rejects(exchangeAppleCode({ code: "used-before", secret: "our-secret", returnTo }, world.fetcher), (error) => {
      assert.ok(error instanceof AppleProblem);
      assert.deepEqual({ step: error.step, status: error.status, code: error.code }, { step: "exchange", status: 400, code: "invalid_grant" });
      assert.doesNotMatch(JSON.stringify(error) + error.message + error.stack, /used-before|our-secret/);
      return true;
    });
    await assert.rejects(revokeAppleToken({ token: "t", secret: "our-secret" }, world.fetcher), (error) => error instanceof AppleProblem && error.step === "revoke" && error.status === undefined);
  });

  it("is a failure when Apple's answer lacks what it should hold", async () => {
    const { world } = fakeApple();
    for (const answer of [{}, { id_token: "a.b.c" }, { refresh_token: "r" }, null]) {
      world.instead["/auth/token"] = () => Response.json(answer);
      await assert.rejects(exchangeAppleCode({ code: "c", secret: "s", returnTo }, world.fetcher), AppleProblem);
    }
  });
});
