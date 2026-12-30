// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportServerError } from "@/lib/diagnostics-server";
import { GET } from "./route";

const world = vi.hoisted(() => ({ exchange: { error: null as object | null }, viewer: (async () => null) as () => Promise<null> }));
const cookie = vi.hoisted(() => ({ gone: [] as string[], cleared: true }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "cleared" }), delete: (name: string) => cookie.gone.push(name) }) }));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ TURNSTILE_SECRET: "secret" }) }));
vi.mock("@/lib/turnstile", () => ({ loginClearanceValid: async () => cookie.cleared, turnstileCookieName: () => "cleared" }));
vi.mock("@/lib/http", () => ({ createSupabaseServer: async () => ({ auth: { exchangeCodeForSession: async () => (earlier.order.push("sign in"), world.exchange) } }) }));
vi.mock("@/lib/viewer", () => ({ loadViewer: () => world.viewer() }));
const earlier = vi.hoisted(() => ({ unfinished: false, order: [] as string[] }));
vi.mock("@/lib/unfinished-sign-out", () => ({
  signOutIsUnfinished: async () => earlier.unfinished,
  finishSignOut: async () => (earlier.order.push("finish"), Promise.reject(new Error("down"))),
  forgetUnfinishedSignOut: async () => void earlier.order.push("forget"),
}));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));

const FAILED = "/login?error=oauth";
const back = async (query: string) => (await GET(new Request(`https://ajinkyans.com/auth/callback?${query}`))).headers.get("location");
const reported = async (query: string, page = "/enter") => {
  expect(await back(query)).toBe(`https://ajinkyans.com${page}`);
  return vi.mocked(reportServerError).mock.calls.map(([report]) => report);
};

beforeEach(() => {
  vi.mocked(reportServerError).mockClear();
  Object.assign(cookie, { gone: [], cleared: true });
  Object.assign(earlier, { unfinished: false, order: [] });
  Object.assign(world, { exchange: { error: null }, viewer: async () => null });
});

describe("coming back from Google or Apple", () => {
  it("reports a sign-in that they finished and we could not", async () => {
    world.exchange = { error: { status: 400, code: "flow_state_expired", message: "words" } };
    expect(await reported("code=9f8e7d", FAILED)).toEqual([{ area: "signIn", step: "exchange", status: 400, code: "flow_state_expired" }]);
  });

  it("reports a member whose profile could not be read", async () => {
    const error = new Error("words");
    world.viewer = () => Promise.reject(error);
    expect(await reported("code=9f8e7d")).toEqual([{ area: "signIn", step: "viewer", error }]);
  });

  it("reports a sign-in that failed there, but not a member who pressed Cancel there", async () => {
    expect(await reported("error=server_error&error_code=unexpected_failure", FAILED)).toEqual([{ area: "signIn", step: "provider", code: "unexpected_failure" }]);
    vi.mocked(reportServerError).mockClear();
    expect(await reported("error=access_denied", "/login")).toEqual([]);
    expect(await reported("error=user_cancelled_authorize", "/login")).toEqual([]);
  });

  it("says the same thing whatever went wrong, so nobody learns whether an address belongs to a member", async () => {
    const unknown = await back("error=server_error&error_code=unexpected_failure&error_description=Database+error+saving+new+user");
    world.exchange = { error: { status: 403, code: "user_banned", message: "words" } };
    expect(unknown).toBe(await back("code=9f8e7d"));
  });

  it("finishes an earlier sign-out before anybody is signed in, and forgets it after, so it can never end the new session", async () => {
    earlier.unfinished = true;
    await back("code=9f8e7d");
    expect(earlier.order).toEqual(["finish", "sign in", "forget"]);
    Object.assign(earlier, { order: [] });
    world.exchange = { error: { status: 400, code: "x", message: "words" } };
    await back("code=9f8e7d");
    expect(earlier.order).toEqual(["finish", "sign in"]);
  });

  it("uses the robot check's pass up, however the sign-in ends", async () => {
    for (const query of ["code=9f8e7d", "error=access_denied", "error=server_error"]) {
      cookie.gone.length = 0;
      await back(query);
      expect(cookie.gone, query).toEqual(["cleared"]);
    }
  });

  it("exchanges nothing without the robot check's pass", async () => {
    cookie.cleared = false;
    expect(await reported("code=9f8e7d", "/login?error=turnstile")).toEqual([]);
  });

  it("reports nothing when all went well", async () => {
    expect(await reported("code=9f8e7d")).toEqual([]);
  });
});
