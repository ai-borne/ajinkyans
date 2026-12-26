// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DB_ERROR_CODES } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { REFUSALS } from "@/lib/vouch-refusal";
import { POST } from "./route";

type Refused = { code: string; message: string } | null;
const world = vi.hoisted(() => ({ refusal: null as { code: string; message: string } | null }));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ IP_HASH_SALT: "a-salt-for-the-tests" }) }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: async () => true }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  clientIp: () => "203.0.113.7",
  authedClient: async () => ({ client: { rpc: async (name: string) => (name === "vouching_enabled" ? { data: true, error: null } : { data: null, error: world.refusal }) } }),
}));

async function vouch(refusal: Refused = null) {
  world.refusal = refusal;
  const response = await POST(new Request("https://ajinkyans.com/api/v1/vouches", { method: "POST", body: JSON.stringify({ subjectId: "someone", turnstileToken: "token" }) }));
  return { status: response.status, body: await response.json() };
}
const raised = (message: string) => ({ code: "P0001", message });

beforeEach(() => vi.mocked(reportServerError).mockClear());

describe("vouching for a member", () => {
  it("says so when it is done", async () => {
    expect(await vouch()).toEqual({ status: 200, body: { ok: true } });
  });

  it("says in the app's own words why it was refused, for each reason a member can meet, and reports none of them", async () => {
    expect(await vouch(raised("you cannot vouch for yourself"))).toEqual({ status: 400, body: { error: apiErrors.vouchSelf } });
    expect(await vouch(raised("only a vouched alumnus can vouch"))).toEqual({ status: 400, body: { error: apiErrors.vouchNotYet } });
    expect(await vouch(raised("already vouched"))).toEqual({ status: 400, body: { error: apiErrors.vouchedAlready } });
    // Two members at the same moment: the second meets the table's own rule.
    expect(await vouch({ code: DB_ERROR_CODES.duplicate, message: "words" })).toEqual({ status: 400, body: { error: apiErrors.vouchedAlready } });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it("answers any other failure in plain words, and reports it by its code alone", async () => {
    expect(await vouch({ code: "42501", message: "permission denied for table vouches" })).toEqual({ status: 400, body: { error: copy.directory.failed } });
    expect(vi.mocked(reportServerError).mock.calls).toEqual([[{ area: "server", step: "save", code: "42501" }]]);
  });

  it("knows the reasons by the very words the newest vouch_for in the database uses", () => {
    const folder = join(import.meta.dirname, "../../../../../../supabase/migrations");
    const newest = readdirSync(folder).sort().map((name) => readFileSync(join(folder, name), "utf8")).filter((sql) => /function (?:public\.)?vouch_for\(/.test(sql)).at(-1) ?? "";
    for (const words of Object.keys(REFUSALS)) expect(newest).toContain(`raise exception '${words}'`);
  });
});
