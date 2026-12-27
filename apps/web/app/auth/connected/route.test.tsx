// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportServerError } from "@/lib/diagnostics-server";
import { endSession } from "@/lib/end-session";
import { GET } from "./route";

const MEMBER = "member-1";
const world = vi.hoisted(() => ({ signedIn: true, exchange: {} as object, codes: [] as string[] }));
vi.mock("@/lib/http", () => ({
  authedClient: async () => (world.signedIn ? { userId: "member-1" } : { error: new Response(null, { status: 401 }) }),
  createSupabaseServer: async () => ({ auth: { exchangeCodeForSession: async (code: string) => (world.codes.push(code), world.exchange) } }),
}));
vi.mock("@/lib/end-session", () => ({ endSession: vi.fn() }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));

const reports = () => vi.mocked(reportServerError).mock.calls.map(([report]) => report);
async function back(query: string) {
  const { pathname, search, host } = new URL((await GET(new Request(`https://ajinkyans.com/auth/connected?${query}`))).headers.get("location")!);
  expect(host).toBe("ajinkyans.com");
  return pathname + search;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(world, { signedIn: true, exchange: { data: { user: { id: MEMBER } }, error: null }, codes: [] });
});

describe("coming back from connecting a second sign-in", () => {
  it("ends in Settings, connected, for the member who left", async () => {
    expect(await back("code=one-time")).toBe("/settings/account?back=connected");
    expect(world.codes).toEqual(["one-time"]);
    expect(reports()).toEqual([]);
  });

  it("signs nobody in: without a session the code is not even looked at", async () => {
    world.signedIn = false;
    expect(await back("code=a-hackers-code")).toBe("/login");
    expect(world.codes).toEqual([]);
  });

  it("ends the session if the code belongs to somebody else, rather than turn one member into another", async () => {
    world.exchange = { data: { user: { id: "somebody-else" } }, error: null };
    expect(await back("code=one-time")).toBe("/login?error=oauth");
    expect(endSession).toHaveBeenCalledWith("local");
    expect(reports()).toEqual([{ area: "connect", step: "viewer" }]);
  });

  it("says so when that sign-in opens another account, which is no fault of ours and is not reported", async () => {
    expect(await back("error=server_error&error_code=identity_already_exists")).toBe("/settings/account?back=taken");
    expect(reports()).toEqual([]);
  });

  it("says nothing of a member who pressed Cancel", async () => {
    for (const word of ["access_denied", "user_cancelled_authorize"]) expect(await back(`error=${word}`)).toBe("/settings/account");
    expect(reports()).toEqual([]);
  });

  it("says that it did not work, and reports the code alone, when it failed there or here", async () => {
    expect(await back("error=server_error&error_code=unexpected_failure&error_description=asha%40example.com")).toBe("/settings/account?back=notConnected");
    world.exchange = { data: null, error: { status: 400, code: "flow_state_expired", message: "words" } };
    expect(await back("code=opened-in-another-browser")).toBe("/settings/account?back=notConnected");
    expect(reports()).toEqual([
      { area: "connect", step: "provider", code: "unexpected_failure" },
      { area: "connect", step: "exchange", status: 400, code: "flow_state_expired" },
    ]);
  });
});
