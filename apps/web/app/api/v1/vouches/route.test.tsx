// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DB_ERROR_CODES, hashIp } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { REFUSALS } from "@/lib/vouch-refusal";
import { POST } from "./route";

type Refused = { code: string; message: string } | null;
const world = vi.hoisted(() => ({ refusal: null as { code: string; message: string } | null, person: true, key: "a-server-key", asked: [] as unknown[] }));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ IP_HASH_SALT: "a-salt-for-the-tests", SUPABASE_SERVICE_ROLE_KEY: world.key }) }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: async () => world.person }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  clientIp: () => "203.0.113.7",
  // The member's own session may only ask whether vouching is open.
  authedClient: async () => ({ userId: MEMBER, client: { rpc: async (name: string) => (name === "vouching_enabled" ? { data: true, error: null } : { data: null, error: { code: "42501", message: name } }) } }),
  createServiceClient: () => ({ rpc: async (...call: unknown[]) => (world.asked.push(call), { data: null, error: world.refusal }) }),
}));
const { MEMBER, SOMEONE } = vi.hoisted(() => ({ MEMBER: "00000000-0000-4000-8000-000000000001", SOMEONE: "00000000-0000-4000-8000-000000000002" }));

async function vouch(refusal: Refused = null, body: unknown = { subjectId: SOMEONE, turnstileToken: "token" }) {
  world.refusal = refusal;
  const response = await POST(new Request("https://ajinkyans.com/api/v1/vouches", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}
const raised = (message: string) => ({ code: "P0001", message });

beforeEach(() => {
  vi.mocked(reportServerError).mockClear();
  Object.assign(world, { person: true, key: "a-server-key", asked: [] });
});

describe("vouching for a member", () => {
  it("says so when it is done", async () => {
    expect(await vouch()).toEqual({ status: 200, body: { ok: true } });
  });

  it("is written by the server, for whoever is signed in and with the address it saw: a request that names another is refused", async () => {
    for (const named of [{ p_voucher: SOMEONE }, { ip_hash: "made-up" }]) expect((await vouch(null, { subjectId: SOMEONE, turnstileToken: "token", ...named })).status).toBe(400);
    expect(world.asked).toEqual([]);
    await vouch();
    expect(world.asked).toEqual([["vouch_by_server", { p_voucher: MEMBER, p_subject: SOMEONE, p_ip_hash: await hashIp("203.0.113.7", "a-salt-for-the-tests") }]]);
  });

  it("is never written when nobody is there, when no real member is named, or without the server's key", async () => {
    world.person = false;
    expect(await vouch()).toEqual({ status: 403, body: { error: apiErrors.vouchCheckFailed } });
    world.person = true;
    for (const body of [null, {}, { subjectId: "someone" }, { subjectId: 7 }]) expect(await vouch(null, body)).toEqual({ status: 400, body: { error: apiErrors.choosePerson } });
    world.key = "";
    expect((await vouch()).status).toBe(503);
    expect(world.asked).toEqual([]);
  });

  it("says in the app's own words why it was refused, for each reason a member can meet, and reports none of them", async () => {
    expect(await vouch(raised("you cannot vouch for yourself"))).toEqual({ status: 400, body: { error: apiErrors.vouchSelf } });
    expect(await vouch(raised("only a vouched alumnus can vouch"))).toEqual({ status: 400, body: { error: apiErrors.vouchNotYet } });
    expect(await vouch(raised("already vouched"))).toEqual({ status: 400, body: { error: apiErrors.vouchedAlready } });
    expect(await vouch(raised("too many vouches today"))).toEqual({ status: 400, body: { error: apiErrors.vouchDayFull } });
    expect(await vouch(raised("too soon to vouch"))).toEqual({ status: 400, body: { error: apiErrors.vouchTooSoon } });
    // Two members at the same moment: the second meets the table's own rule.
    expect(await vouch({ code: DB_ERROR_CODES.duplicate, message: "words" })).toEqual({ status: 400, body: { error: apiErrors.vouchedAlready } });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it("says the limits in the numbers the database holds, in the words Sunil approved", () => {
    expect(apiErrors.vouchDayFull).toBe("You have vouched for 5 members today. You can go on tomorrow.");
    expect(apiErrors.vouchTooSoon).toBe("You can vouch for others 7 days after you were confirmed.");
    expect(copy.directory.limits).toBe("You can vouch for up to 5 members a day, from 7 days after you were confirmed.");
  });

  it("answers any other failure in plain words, and reports it by its code alone", async () => {
    expect(await vouch({ code: "42501", message: "permission denied for table vouches" })).toEqual({ status: 400, body: { error: copy.directory.failed } });
    expect(vi.mocked(reportServerError).mock.calls).toEqual([[{ area: "server", step: "save", code: "42501" }]]);
  });

  it("knows the reasons by the very words the newest vouch_by_server in the database uses", () => {
    const folder = join(import.meta.dirname, "../../../../../../supabase/migrations");
    const newest = readdirSync(folder).sort().map((name) => readFileSync(join(folder, name), "utf8")).filter((sql) => /function (?:public\.)?vouch_by_server\(/.test(sql)).at(-1) ?? "";
    for (const words of Object.keys(REFUSALS)) expect(newest).toContain(`raise exception '${words}'`);
  });
});
