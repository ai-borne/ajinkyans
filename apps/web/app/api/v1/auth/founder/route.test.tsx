// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { POST } from "./route";

const world = vi.hoisted(() => ({ email: "founder@example.com" as string | null, refusal: null as { code: string; message: string } | null }));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ FOUNDER_EMAILS: "founder@example.com", SUPABASE_SERVICE_ROLE_KEY: "made-up" }) }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  // The session's own address says founder throughout: only the one Google vouches for may count.
  authedClient: async () => ({ email: "founder@example.com", googleEmail: world.email, userId: "u1" }),
  createServiceClient: () => ({ rpc: async () => ({ error: world.refusal }) }),
}));

async function ask() {
  const response = await POST(new Request("https://ajinkyans.com/api/v1/auth/founder", { method: "POST" }));
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  vi.mocked(reportServerError).mockClear();
  Object.assign(world, { email: "founder@example.com", refusal: null });
});

describe("making a founder an admin", () => {
  it("does so for a founder, and for nobody else", async () => {
    expect(await ask()).toEqual({ status: 200, body: { ok: true } });
    world.email = "someone@example.com";
    expect(await ask()).toEqual({ status: 403, body: { error: apiErrors.notFounder } });
  });

  it("refuses a hidden address, one Google has not verified, and one that only looks like a founder's", async () => {
    for (const email of [null, "x7k2@privaterelay.appleid.com", "founder@example.com.evil.test", "founder+1@example.com", "f\u043eunder@example.com", " "]) {
      world.email = email;
      expect(await ask(), String(email)).toEqual({ status: 403, body: { error: apiErrors.notFounder } });
    }
  });

  it("answers a failure in plain words, and reports it by its code alone", async () => {
    world.refusal = { code: "42501", message: "permission denied for table profiles" };
    expect(await ask()).toEqual({ status: 400, body: { error: copy.profile.founderSkipped } });
    expect(vi.mocked(reportServerError).mock.calls).toEqual([[{ area: "server", step: "save", code: "42501" }]]);
  });
});
