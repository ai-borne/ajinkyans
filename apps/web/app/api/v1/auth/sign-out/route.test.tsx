// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_COOKIE } from "@/lib/family-cookie";
import { SERVICE_WAITS_MS, UNFINISHED_COOKIE, forgetUnfinishedSignOut } from "@/lib/unfinished-sign-out";
import { POST as signOut } from "../../../../auth/sign-out/route";
import { POST as finish } from "./route";

// Signing out while the sign-in service is out of reach, and finishing it later. The routes, the sign-in library and the cookies' names are
// the real ones. Only the service and the browser's jar are made up.
type Kept = { value: string; options?: { httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string; maxAge?: number } };
const { jar, env } = vi.hoisted(() => ({ jar: new Map<string, unknown>(), env: { SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "server-only", SITE_URL: "https://ajinkyans.com" } }));
const cookies = jar as Map<string, Kept>;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookies.has(name) ? { name, value: cookies.get(name)!.value } : undefined),
    getAll: () => [...cookies].map(([name, { value }]) => ({ name, value })),
    set: (name: string, value: string, options?: Kept["options"]) => (options?.maxAge === 0 ? cookies.delete(name) : cookies.set(name, { value, options })),
    delete: (name: string) => cookies.delete(name),
  }),
}));
vi.mock("@/lib/env", () => ({ workerEnv: () => env, configured: () => true }));

const SESSION = "sb-project-auth-token";
const REFRESH = "made-up-refresh-token";
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const until = () => Math.floor(Date.now() / 1000) + 3600;
const sessionWith = (refresh_token: string) => ({ access_token: `${part({ alg: "HS256" })}.${part({ sub: "m1", exp: until() })}.c2ln`, refresh_token, token_type: "bearer", expires_in: 3600, expires_at: until(), user: { id: "m1" } });

// "up": it does as it is asked. "down": it answers nothing useful. "gone": it no longer knows the session.
type Service = "up" | "down" | "gone" | "unreachable" | "downAfterRenewing";
let service: Service = "up";
let asked: string[] = [];
async function answer(address: string | URL | Request, init?: RequestInit): Promise<Response> {
  const { pathname, search } = new URL(address instanceof Request ? address.url : address);
  asked.push(`${pathname}${search} ${String(init?.body ?? "")}`.trim());
  if (service === "unreachable") throw new TypeError("fetch failed");
  if (service === "down") return Response.json({}, { status: 503 });
  if (service === "gone") return Response.json({ code: "refresh_token_not_found", msg: "gone" }, { status: 400 });
  if (pathname.endsWith("/token")) return Response.json(sessionWith("renewed"));
  return service === "downAfterRenewing" ? Response.json({}, { status: 503 }) : new Response(null, { status: 204 });
}
const at = (path: string) => new Request(`https://ajinkyans.com${path}`, { method: "POST" });
const leave = () => signOut(at("/auth/sign-out"));
/**
 * The library asks a service that does not answer again and again, so then time is made to pass, once the service has been asked. While it
 * answers, time is real: sealing what is kept takes as long as this computer needs, and a made-up clock would run ahead of it.
 */
async function tryAgain(): Promise<unknown> {
  if (service !== "down" && service !== "unreachable") return (await finish()).json();
  const before = asked.length;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let answered = false;
  const answer = finish().finally(() => (answered = true));
  while (!answered && asked.length === before) await new Promise((resolve) => setImmediate(resolve));
  await vi.advanceTimersByTimeAsync(SERVICE_WAITS_MS);
  vi.useRealTimers();
  return (await answer).json();
}
const loggedOut = () => asked.filter((line) => line.startsWith("/auth/v1/logout"));

beforeEach(() => {
  service = "up";
  asked = [];
  cookies.clear();
  const whole = `base64-${part(sessionWith(REFRESH))}`;
  cookies.set(`${SESSION}.0`, { value: whole.slice(0, 200) }).set(`${SESSION}.1`, { value: whole.slice(200) });
  cookies.set(SHARE_COOKIE, { value: "a-family-link" }).set("aj_layout", { value: "grid" });
  vi.stubGlobal("fetch", vi.fn(answer));
});
afterEach(() => vi.unstubAllGlobals());

describe("signing out", () => {
  it("ends the session everywhere and takes the family link with it, but not how photographs are laid out", async () => {
    expect((await leave()).status).toBe(303);
    expect(loggedOut()).toEqual(["/auth/v1/logout?scope=global"]);
    expect([...cookies.keys()]).toEqual(["aj_layout"]);
  });

  it.each(["down", "unreachable"] as const)("forgets everything on this device all the same when the service is %s, and keeps what is needed to finish", async (state) => {
    service = state;
    expect((await leave()).status).toBe(303);
    expect([...cookies.keys()].sort()).toEqual(["aj_layout", UNFINISHED_COOKIE].sort());
  });

  it("does not hold the member up when the service never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const leaving = leave();
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    expect((await leaving).status).toBe(303);
    expect(cookies.has(UNFINISHED_COOKIE)).toBe(true);
    expect(cookies.has(`${SESSION}.0`)).toBe(false);
  });

  it("keeps it so that no script and no person can read or use it: sealed, for the server alone", async () => {
    service = "down";
    await leave();
    const { value, options } = cookies.get(UNFINISHED_COOKIE)!;
    expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(options!.maxAge).toBeLessThanOrEqual(30 * 24 * 60 * 60);
    for (const read of [value, Buffer.from(value, "base64url").toString("latin1")]) expect(read).not.toContain(REFRESH);
  });

  it("has nothing to finish for a session that the service no longer knows", async () => {
    service = "gone";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "session_not_found" }, { status: 403 })));
    await leave();
    expect(cookies.has(UNFINISHED_COOKIE)).toBe(false);
  });
});

describe("a sign-out that is still to be finished", () => {
  beforeEach(async () => {
    service = "down";
    await leave();
    asked = [];
  });

  it("is finished once the service answers: the kept session is ended everywhere, and nothing stays", async () => {
    service = "up";
    expect(await tryAgain()).toEqual({ finished: true });
    expect(asked[0]).toContain(REFRESH);
    expect(loggedOut()).toEqual(["/auth/v1/logout?scope=global"]);
    expect([...cookies.keys()]).toEqual(["aj_layout"]);
  });

  it("signs nobody in on the way", async () => {
    service = "up";
    await tryAgain();
    expect([...cookies.keys()].some((name) => name.startsWith("sb-"))).toBe(false);
  });

  it("waits for the next time while the service is still out of reach", async () => {
    for (const state of ["down", "unreachable"] as const) {
      service = state;
      expect(await tryAgain()).toEqual({ finished: false });
      expect(cookies.has(UNFINISHED_COOKIE)).toBe(true);
    }
  });

  it("goes on from the renewed session when the service stops in the middle", async () => {
    service = "downAfterRenewing";
    expect(await tryAgain()).toEqual({ finished: false });
    service = "up";
    asked = [];
    expect(await tryAgain()).toEqual({ finished: true });
    expect(asked[0]).toContain("renewed");
  });

  it("is over when the service no longer knows the session", async () => {
    service = "gone";
    expect(await tryAgain()).toEqual({ finished: true });
    expect(cookies.has(UNFINISHED_COOKIE)).toBe(false);
  });

  it("is over when somebody has changed what was kept, and the service is not asked", async () => {
    cookies.set(UNFINISHED_COOKIE, { value: "made-up" });
    expect(await tryAgain()).toEqual({ finished: true });
    expect([asked, cookies.has(UNFINISHED_COOKIE)]).toEqual([[], false]);
  });

  it("is forgotten once somebody has signed in, so it can never end their new session", async () => {
    await forgetUnfinishedSignOut();
    service = "up";
    expect(await tryAgain()).toEqual({ finished: true });
    expect(asked).toEqual([]);
  });
});
