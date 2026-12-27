import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { APPLE_CLIENT_ID } from "./apple-secret.ts";
import { APPLE_ORIGIN } from "./apple-token.ts";

// Test support: a made-up Apple with a real signing key of its own, so a test can forge a token as well as make a true one.

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export const APPLE_SUBJECT = "001234.made0up0member0at0apple.0001";
export const appleSeconds = 1_800_000_000;

export function signedToken(claims: object, { key, header = {} }: { key: KeyObject; header?: object }): string {
  const body = `${encode({ alg: "RS256", kid: "apple-1", ...header })}.${encode(claims)}`;
  return `${body}.${sign("sha256", Buffer.from(body), key).toString("base64url")}`;
}

export function fakeApple() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const claims = { iss: APPLE_ORIGIN, aud: APPLE_CLIENT_ID, sub: APPLE_SUBJECT, iat: appleSeconds - 5, exp: appleSeconds + 600, nonce: "the-nonce" };
  const asked: { path: string; form: Record<string, string> | null }[] = [];
  const world: { claims: Record<string, unknown>; instead: Record<string, () => Response | Promise<Response>>; fetcher: typeof fetch } = {
    claims,
    // What Apple answers in place of its usual answer, by path.
    instead: {},
    fetcher: (async (input: string | URL | Request, init?: RequestInit) => {
      const { origin, pathname: path } = new URL(String(input));
      if (origin !== APPLE_ORIGIN) throw new Error(`not Apple: ${origin}`);
      asked.push({ path, form: init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null });
      const other = world.instead[path];
      if (other) return other();
      if (path === "/auth/keys") return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "apple-1", alg: "RS256", use: "sig" }] });
      if (path === "/auth/token") return Response.json({ access_token: "made-up-access", refresh_token: "made-up-refresh", id_token: signedToken(world.claims, { key: privateKey }) });
      if (path === "/auth/revoke") return new Response(null, { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch,
  };
  return { world, asked, privateKey, trueClaims: claims };
}
