// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportServerError } from "@/lib/diagnostics-server";
import { GET } from "./route";

const world = vi.hoisted(() => ({ exchange: { error: null as object | null }, viewer: (async () => null) as () => Promise<null> }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "cleared" }) }) }));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ TURNSTILE_SECRET: "secret" }) }));
vi.mock("@/lib/turnstile", () => ({ loginClearanceValid: async () => true, turnstileCookieName: () => "cleared" }));
vi.mock("@/lib/http", () => ({ createSupabaseServer: async () => ({ auth: { exchangeCodeForSession: async () => world.exchange } }) }));
vi.mock("@/lib/viewer", () => ({ loadViewer: () => world.viewer() }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));

const reported = async (query: string) => {
  const response = await GET(new Request(`https://ajinkyans.com/auth/callback?${query}`));
  expect(response.headers.get("location")).toBe("https://ajinkyans.com/enter");
  return vi.mocked(reportServerError).mock.calls.map(([report]) => report);
};

beforeEach(() => {
  vi.mocked(reportServerError).mockClear();
  Object.assign(world, { exchange: { error: null }, viewer: async () => null });
});

describe("coming back from Google", () => {
  it("reports a sign-in that Google finished and we could not", async () => {
    world.exchange = { error: { status: 400, code: "flow_state_expired", message: "words" } };
    expect(await reported("code=9f8e7d")).toEqual([{ area: "signIn", step: "exchange", status: 400, code: "flow_state_expired" }]);
  });

  it("reports a member whose profile could not be read", async () => {
    const error = new Error("words");
    world.viewer = () => Promise.reject(error);
    expect(await reported("code=9f8e7d")).toEqual([{ area: "signIn", step: "viewer", error }]);
  });

  it("reports a sign-in that failed at Google, but not a member who pressed Cancel there", async () => {
    expect(await reported("error=server_error&error_code=unexpected_failure")).toEqual([{ area: "signIn", step: "provider", code: "unexpected_failure" }]);
    vi.mocked(reportServerError).mockClear();
    expect(await reported("error=access_denied")).toEqual([]);
  });

  it("reports nothing when all went well", async () => {
    expect(await reported("code=9f8e7d")).toEqual([]);
  });
});
