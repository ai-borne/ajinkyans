import { SHARE_TOKEN_PATTERN, hashShareToken, issueShareToken } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { shareableUrl } from "@/lib/native-share";
import { fakeMember, fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { GET, POST } from "./route";

// The real routes, with only the sign-in, the two database clients and the settings stood in for. A member asks for
// a batch's family link with their own session; the server checks they may open the archive, then writes the link with
// its own client: a fresh id, and only the token's hash.
const me = "00000000-0000-4000-8000-0000000010b1";
const origin = "https://ajinkyans.test";
const secret = "test-secret-for-share-links";
const ends = "2026-12-23T10:00:00+00:00";
const siteEnv = vi.hoisted(() => ({ SITE_URL: "" }));
let signedIn: boolean;
let member: ReturnType<typeof fakeMember>;
let service: ReturnType<typeof fakeService> | null;
let reply: (query: FakeQuery) => FakeReply;

vi.mock("@/lib/http", async () => ({
  json: (await vi.importActual<typeof import("@/lib/responses")>("@/lib/responses")).json,
  authedClient: async () =>
    signedIn ? { client: member.client, userId: me, email: null } : { error: Response.json({ error: "sign in" }, { status: 401 }) },
}));
vi.mock("@/lib/family-service", () => ({ familyService: () => service?.client ?? null, familySecret: () => secret }));
vi.mock("@/lib/env", async () => {
  const { siteAddress } = await vi.importActual<typeof import("@/lib/site-address")>("@/lib/site-address");
  return { workerEnv: () => siteEnv, siteUrl: (request: Request, env: typeof siteEnv) => siteAddress(request.url, env.SITE_URL) };
});

beforeEach(() => {
  signedIn = true;
  siteEnv.SITE_URL = origin;
  member = fakeMember({ status: "vouched", role: "alumnus" });
  reply = (query) => (query.steps.some(([step]) => step === "insert") ? { data: { expires_at: ends } } : { data: [] });
  service = fakeService((query) => reply(query));
});

const post = (body: unknown) =>
  POST(new Request(`${origin}/api/v1/shares`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
const inserts = () => service!.queries.filter((query) => query.steps.some(([step]) => step === "insert"));

describe("asking for a batch's family link", () => {
  it("makes a link with a fresh id and only the token's hash, and answers with its address and end", async () => {
    const response = await post({ kind: "batch", batchYear: 1998 });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = (await response.json()) as { url: string; expiresAt: string };
    expect(body.expiresAt).toBe(ends);
    const token = body.url.slice(`${origin}/s/`.length);
    expect(body.url.startsWith(`${origin}/s/`)).toBe(true);
    expect(token).toMatch(SHARE_TOKEN_PATTERN);
    const [written] = inserts();
    const row = written?.steps.find(([step]) => step === "insert")?.[1] as Record<string, unknown>;
    expect(row).toMatchObject({ created_by: me, kind: "batch", batch_year: 1998, photo_id: null, token_hash: await hashShareToken(token) });
    expect((await issueShareToken({ secret, linkId: row.id as string })).token).toBe(token);
    expect(JSON.stringify(service!.queries)).not.toContain(token);
  });

  it("gives a link the page can share when the app runs on this computer at another port than the configured one", async () => {
    siteEnv.SITE_URL = "http://localhost:5173";
    const page = "http://localhost:5175";
    const response = await POST(new Request(`${page}/api/v1/shares`, { method: "POST", body: JSON.stringify({ kind: "batch", batchYear: 2002 }) }));
    const { url } = (await response.json()) as { url: string };
    expect(url.startsWith(`${page}/s/`)).toBe(true);
    expect(shareableUrl(url, page)).toBe(url);
  });

  it("makes a fresh link each time the same batch is shared again", async () => {
    const first = (await (await post({ kind: "batch", batchYear: 1998 })).json()) as { url: string };
    const second = (await (await post({ kind: "batch", batchYear: 1998 })).json()) as { url: string };
    expect(first.url).not.toBe(second.url);
    expect(inserts()).toHaveLength(2);
  });

  it("refuses anything but a batch and its year, and writes nothing", async () => {
    for (const body of [{ kind: "archive" }, { kind: "member" }, { kind: "photo", photoId: me }, { kind: "batch", batchYear: 1800 }, { kind: "batch", batchYear: 1998, createdBy: me }, "x"]) {
      const response = await post(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(await response.json()).toEqual({ error: apiErrors.shareInvalid });
    }
    expect(inserts()).toEqual([]);
  });

  it("says when the member already has too many live links", async () => {
    reply = () => ({ error: { code: "53400", message: "limit" } });
    const response = await post({ kind: "batch", batchYear: 1998 });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: copy.share.familyLimit });
  });

  it("answers 401 to a visitor, and 403 to a member who cannot open the archive, before touching any link", async () => {
    signedIn = false;
    expect((await post({ kind: "batch", batchYear: 1998 })).status).toBe(401);
    signedIn = true;
    member = fakeMember({ status: "pending", role: "alumnus" });
    const pending = await post({ kind: "batch", batchYear: 1998 });
    expect(pending.status).toBe(403);
    expect(await pending.json()).toEqual({ error: apiErrors.forbidden });
    member = fakeMember(null);
    expect((await post({ kind: "batch", batchYear: 1998 })).status).toBe(403);
    expect(service!.queries).toEqual([]);
  });

  it("answers 503 when the server's own client or the database is not there", async () => {
    reply = () => "throws";
    expect((await post({ kind: "batch", batchYear: 1998 })).status).toBe(503);
    service = null;
    const response = await post({ kind: "batch", batchYear: 1998 });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: apiErrors.shareUnavailable });
  });
});

describe("listing the member's own family links", () => {
  const row = { id: "00000000-0000-4000-8000-0000000010a1", kind: "batch", batch_year: 1998, created_at: "2026-12-20T10:00:00+00:00", expires_at: ends };

  it("lists only the member's own live links, with no token or hash", async () => {
    reply = () => ({ data: [row] });
    const response = await GET(new Request(`${origin}/api/v1/shares`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      links: [{ id: row.id, kind: "batch", batchYear: 1998, createdAt: row.created_at, expiresAt: ends }],
    });
    expect(service!.queries[0]?.steps).toContainEqual(["eq", "created_by", me]);
    expect(service!.queries[0]?.steps).toContainEqual(["is", "revoked_at", null]);
  });

  it("answers 401 to a visitor and 503 when the list cannot be read", async () => {
    signedIn = false;
    expect((await GET(new Request(`${origin}/api/v1/shares`))).status).toBe(401);
    signedIn = true;
    reply = () => ({ error: { message: "denied" } });
    expect((await GET(new Request(`${origin}/api/v1/shares`))).status).toBe(503);
  });
});
