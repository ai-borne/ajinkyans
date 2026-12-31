import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { E2E_ADDRESSES, FAKE_KEYS } from "../lib/e2e-env.ts";
import { accountOf, accountWith, awayFor, isUnanswered, type FakeAccount } from "./fake-accounts.ts";
import { MEMBER } from "./fake-data.ts";
import { answer, noAnswer, type FakeAnswer, type FakeRequest } from "./fake-http.ts";

// The fake sign-in service: enough of Supabase Auth for a member to be signed in, checked and signed out. Its signing key
// is made when it starts, lives only in memory and is gone when it stops, so its sessions are worth nothing anywhere else.

const SESSION_SECONDS = 60 * 60;
/** The password for a sign-in from hours ago, whose pass has run out. */
export const HOURS_AGO = "made-up, hours ago";
const SIGNATURE = "ieee-p1363";
const seconds = () => Math.floor(Date.now() / 1000);
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

type Claims = { sub: string; email: string; session_id: string; exp: number };

export type FakeAuth = {
  handle: (request: FakeRequest) => FakeAnswer | null;
  /** The member a token belongs to, if this run signed it and it is still in date. */
  memberOf: (token: string | null) => string | null;
  /** Whether that token's session has been ended, with time left on the token itself. */
  ended: (token: string | null) => boolean;
  /** The sign-ins of a member that are still open. */
  signInsOf: (memberId: string) => string[];
};

export function fakeAuth(): FakeAuth {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const kid = randomUUID();
  // The open sessions: whose each is, and when it began. Renewing one changes neither.
  const live = new Map<string, { memberId: string; began: number }>();
  // The sessions that can be renewed, by the token that renews each.
  const renewable = new Map<string, { account: FakeAccount; session_id: string }>();
  const metadataOf = ({ signIns }: FakeAccount) => ({ provider: signIns[0], providers: signIns });
  const userOf = (account: FakeAccount) => ({
    id: account.id,
    aud: "authenticated",
    role: "authenticated",
    email: account.email,
    user_metadata: {},
    app_metadata: metadataOf(account),
    identities: account.signIns.map((provider) => ({ provider, id: `${provider}-${account.id}`, identity_data: { sub: `${provider}-${account.id}` } })),
    created_at: MEMBER.created_at,
  });

  function signIn(account: FakeAccount, session_id: string = randomUUID(), hoursAgo = 0) {
    const user = userOf(account);
    if (!live.has(session_id)) live.set(session_id, { memberId: account.id, began: Date.now() });
    const issued = seconds() - hoursAgo * SESSION_SECONDS;
    const exp = issued + SESSION_SECONDS;
    const claims = { sub: user.id, aud: user.aud, role: user.role, email: user.email, user_metadata: {}, app_metadata: user.app_metadata, session_id, iat: issued, exp };
    const body = `${encode({ alg: "ES256", typ: "JWT", kid })}.${encode(claims)}`;
    const signature = sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: SIGNATURE }).toString("base64url");
    const refresh_token = randomUUID();
    renewable.set(refresh_token, { account, session_id });
    return { access_token: `${body}.${signature}`, token_type: "bearer", expires_in: SESSION_SECONDS, expires_at: exp, refresh_token, user };
  }

  function read(token: string | null): Claims | null {
    const [header, payload, signature] = token?.split(".") ?? [];
    if (!header || !payload || !signature) return null;
    const key = { key: publicKey, dsaEncoding: SIGNATURE } as const;
    if (!verify("sha256", Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, "base64url"))) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Claims;
    return claims.exp > seconds() ? claims : null;
  }

  function whileAway(email: string | undefined): FakeAnswer | null {
    const how = awayFor(email);
    return how ? (how === "broken" ? answer(500, {}) : noAnswer(how)) : null;
  }

  function renew(token: string): FakeAnswer {
    const known = renewable.get(token);
    const away = whileAway(known?.account.email);
    if (away) return away;
    renewable.delete(token);
    if (!known || !live.has(known.session_id)) return answer(400, { error_code: "refresh_token_not_found", msg: "Signed out" });
    return answer(200, signIn(known.account, known.session_id));
  }

  // As public.end_sign_ins does (supabase/migrations/20270108120000_kept_photos_and_sign_outs.sql), for the server's own key alone.
  function endSignIns({ p_member, p_sign_in, p_given_at, p_left_at }: Record<string, unknown>): FakeAnswer {
    const left = Math.min(Date.parse(String(p_left_at)), Date.now());
    const before = live.has(String(p_sign_in)) ? left : Math.min(left, Date.parse(String(p_given_at)));
    for (const [id, { memberId, began }] of live) if (memberId === p_member && (began < before || id === p_sign_in)) live.delete(id);
    return answer(200, true);
  }

  return {
    signInsOf: (memberId) => [...live].filter(([, session]) => session.memberId === memberId).map(([id]) => id),
    memberOf: (token) => read(token)?.sub ?? null,
    ended(token) {
      const claims = read(token);
      return claims !== null && !live.has(claims.session_id);
    },
    handle({ method, path, query, body, token }) {
      switch (`${method} ${path}`) {
        case "GET /auth/v1/.well-known/jwks.json":
          return answer(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig", key_ops: ["verify"] }] });
        case "POST /auth/v1/token": {
          const grant = query.get("grant_type");
          if (grant === "refresh_token") return renew(String(body.refresh_token));
          if (grant !== "password" && grant !== "pkce") return null;
          // Back from the Google stand-in (e2e/member-policy.spec.ts), the code is the member's email.
          const asked = grant === "password" ? body.email : body.code_verifier && body.auth_code;
          const account = accountWith(asked);
          return account ? answer(200, signIn(account, undefined, body.password === HOURS_AGO ? 2 : 0)) : answer(400, { error_code: "invalid_credentials", msg: "Not a made-up member" });
        }
        case "GET /auth/v1/user": {
          const claims = read(token);
          const account = accountOf(claims?.sub);
          return claims && account && live.has(claims.session_id) ? answer(200, userOf(account)) : answer(403, { error_code: "session_not_found", msg: "Signed out" });
        }
        // Connecting a second sign-in: the address to open next, which the tests stand in for (e2e/stand-ins.ts).
        case "GET /auth/v1/user/identities/authorize":
          return read(token) ? answer(200, { url: `${E2E_ADDRESSES.backend}/auth/v1/authorize?${query}` }) : answer(401, { error_code: "no_authorization", msg: "Not signed in" });
        case "POST /auth/v1/logout": {
          const claims = read(token);
          const away = isUnanswered(claims?.email) ? answer(503, {}) : whileAway(claims?.email);
          if (away) return away;
          // This one alone, whatever was asked: other tests are signed in as the same member at the same time.
          if (claims) live.delete(claims.session_id);
          return answer(204, null);
        }
        case "POST /rest/v1/rpc/end_sign_ins":
          return token === FAKE_KEYS.service ? endSignIns(body) : answer(403, { code: "42501", message: "denied" });
        default:
          return null;
      }
    },
  };
}
