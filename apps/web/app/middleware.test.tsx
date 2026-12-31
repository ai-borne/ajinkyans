// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { FINISH_SIGN_OUT_PATH, SIGN_OUT_PATH } from "@ajinkyans/core/sign-out";
import { SITE_ORIGIN } from "@/lib/site-origin";
import { middleware } from "../middleware";

// The door every request goes through, with the real sign-in library. Only the sign-in service is made up.
const { env } = vi.hoisted(() => ({ env: { SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "anon", SITE_URL: "https://ajinkyans.com" } }));
vi.mock("cloudflare:workers", () => ({ env, waitUntil: () => undefined }));

const COOKIE = "sb-project-auth-token";
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (until: number) => `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: "m1", exp: until })}.c2ln`;
const now = () => Math.floor(Date.now() / 1000);
const session = (until: number, refresh: string) => ({ access_token: token(until), refresh_token: refresh, token_type: "bearer", expires_in: until - now(), expires_at: until, user: { id: "m1" } });
const written = (value: object) => `base64-${part(value)}`;
const ask = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) => middleware(new NextRequest(`${SITE_ORIGIN}${path}`, init));

const service = vi.fn(async (_address: string | URL | Request, _init?: RequestInit) => Response.json({}, { status: 400 }));
beforeEach(() => {
  service.mockReset().mockImplementation(async () => Response.json({}, { status: 400 }));
  vi.stubGlobal("fetch", service);
  env.SITE_URL = SITE_ORIGIN;
});
afterEach(() => vi.unstubAllGlobals());

describe("a member's session cookie from before", () => {
  const renewed = async () => {
    service.mockImplementation(async (address) => (String(address instanceof Request ? address.url : address).includes("/auth/v1/token") ? Response.json(session(now() + 3600, "next")) : Response.json({ keys: [] })));
    const answer = await ask("/archive", { headers: { cookie: `${COOKIE}=${written(session(now() - 60, "before"))}` } });
    return answer.headers.getSetCookie().filter((line) => line.startsWith(`${COOKIE}=`));
  };

  it("still signs them in, and is written again under its own name, for https alone", async () => {
    const lines = await renewed();
    const line = lines.at(-1) ?? "";
    expect(service.mock.calls.some(([, init]) => String(init?.body).includes("before"))).toBe(true);
    expect(JSON.parse(Buffer.from(line.split(";")[0]!.slice(`${COOKIE}=base64-`.length), "base64url").toString()).refresh_token).toBe("next");
    expect(line).toMatch(/;\s*secure/i);
    expect(line).toMatch(/;\s*samesite=lax/i);
    expect(line).toMatch(/;\s*path=\//i);
    // The page talks to the database with it, so it has to be able to read it (lib/session-cookie.ts).
    expect(line).not.toMatch(/httponly/i);
  });

  it("works without https on a computer that has none", async () => {
    env.SITE_URL = "http://localhost:5173";
    const lines = await renewed();
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.at(-1)).not.toMatch(/;\s*secure/i);
  });
});

describe("a sign-out", () => {
  const over = () => ({ cookie: `${COOKIE}=${written(session(now() - 60, "before"))}` });
  const press = (path: string, headers: Record<string, string> = {}) => ask(path, { method: "POST", headers: { "sec-fetch-site": "same-origin", ...over(), ...headers } });

  it.each([SIGN_OUT_PATH, FINISH_SIGN_OUT_PATH])("goes straight on to %s: no sign-in is checked or renewed for somebody who is leaving", async (path) => {
    service.mockImplementation(() => new Promise(() => undefined));
    const answer = await press(path);
    expect(answer.status).toBe(200);
    expect(service).not.toHaveBeenCalled();
    expect(answer.headers.getSetCookie()).toEqual([]);
  });

  it.each([SIGN_OUT_PATH, FINISH_SIGN_OUT_PATH])("keeps everything else that is done in front of %s", async (path) => {
    const { headers } = await press(path);
    // The address under /api is private, and is marked so like every other one there.
    const ofPrivate = path === FINISH_SIGN_OUT_PATH ? ["private, no-store", "noindex, noimageindex, noarchive"] : [null, null];
    expect([headers.get("cache-control"), headers.get("x-robots-tag")]).toEqual(ofPrivate);
    for (const site of ["cross-site", "same-site"]) expect((await press(path, { "sec-fetch-site": site })).status, site).toBe(403);
  });

  it.each(["/", "/login", "/archive", "/settings", "/auth/callback", "/auth/sign-out-of-here", "/api/v1/auth/sign-out/more", "/api/v1/photos/gone"])("is those two addresses alone: %s renews a sign-in as before", async (path) => {
    await press(path);
    expect(service.mock.calls.some(([address]) => String(address instanceof Request ? address.url : address).includes("grant_type=refresh_token"))).toBe(true);
  });
});

describe("a cookie that cannot be read", () => {
  it.each(["%", "base64-%%%", "base64-e30", "base64-bnVsbA", "{", "null", '"x"', "base64-", "%E0%A4%A"])("%s is passed over", async (value) => {
    for (const name of [COOKIE, `${COOKIE}.0`, "aj_share", "aj_turnstile_login", "aj_layout"]) expect((await ask("/archive", { headers: { cookie: `${name}=${value}` } })).status, name).toBe(200);
  });
});

describe("a request made by a page of another website", () => {
  const from = (site: string, method: string, headers: Record<string, string> = {}) => ask("/api/v1/shares", { method, headers: { "sec-fetch-site": site, cookie: `${COOKIE}=x`, ...headers } });

  it("changes nothing: it is refused before the session is looked at", async () => {
    for (const path of ["/api/v1/shares", SIGN_OUT_PATH, FINISH_SIGN_OUT_PATH, "/api/v1/photos/1/tags"]) expect((await ask(path, { method: "POST", headers: { "sec-fetch-site": "cross-site" } })).status, path).toBe(403);
    expect((await from("cross-site", "DELETE")).status).toBe(403);
    expect(service).not.toHaveBeenCalled();
  });

  it("goes on when our own page makes it, when it only opens a page, and when an app sends its sign-in with it", async () => {
    expect((await from("same-origin", "POST")).status).toBe(200);
    expect((await from("cross-site", "GET")).status).toBe(200);
    expect((await from("cross-site", "POST", { authorization: "Bearer abc" })).status).toBe(200);
  });
});
