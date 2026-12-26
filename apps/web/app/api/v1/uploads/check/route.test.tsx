// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { POST } from "./route";

// The steps are tested in lib/upload-check.test.ts. This runs the route itself, against Cloudflare's answer as it really comes, to show
// that it verifies the purpose and the site, and starts the count again for nobody but the signed-in member.
const MEMBER = "0b0e8b2c-0000-4000-8000-000000000001";
const outside = vi.hoisted(() => ({ rpc: vi.fn(), verdict: {} as Record<string, unknown> }));

vi.mock("@/lib/env", () => ({ workerEnv: () => ({ TURNSTILE_SECRET: "secret", TURNSTILE_HOSTNAMES: "ajinkyans.test" }) }));
vi.mock("@/lib/http", () => ({
  authedClient: async () => ({
    client: {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { status: "vouched" } }) }) }) }),
      rpc: async () => ({ data: true, error: null }),
    },
    userId: "0b0e8b2c-0000-4000-8000-000000000001",
    email: null,
  }),
  clientIp: () => "203.0.113.7",
  createServiceClient: () => ({ rpc: outside.rpc }),
}));

const ask = (body: unknown = { token: "proof" }) => POST(new Request("https://ajinkyans.test/api/v1/uploads/check", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  outside.rpc.mockReset().mockResolvedValue({ error: null });
  outside.verdict = { success: true, action: "upload", hostname: "ajinkyans.test" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(outside.verdict));
});

describe("POST /api/v1/uploads/check", () => {
  it("starts the signed-in member's count again once Cloudflare vouches for the proof", async () => {
    expect((await ask()).status).toBe(200);
    expect(outside.rpc.mock.calls).toEqual([["upload_check_passed", { p_member: MEMBER }]]);
  });

  it.each([
    ["one Cloudflare does not accept", { success: false }],
    ["one made to sign in", { action: "login" }],
    ["one made to vouch", { action: "vouch" }],
    ["one made on another site", { hostname: "other-site.example" }],
  ])("refuses %s", async (_, verdict) => {
    Object.assign(outside.verdict, verdict);
    const response = await ask();
    expect([response.status, await response.json()]).toEqual([403, { error: apiErrors.checkNotPassed }]);
    expect(outside.rpc).not.toHaveBeenCalled();
  });

  it("asks Cloudflare nothing about a request that names another member", async () => {
    expect((await ask({ token: "proof", p_member: "someone-else" })).status).toBe(400);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(outside.rpc).not.toHaveBeenCalled();
  });
});
