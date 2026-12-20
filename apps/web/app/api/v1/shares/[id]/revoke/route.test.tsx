import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { fakeMember, fakeService, type FakeReply } from "@/screen-test/fake-service";
import { POST } from "./route";

// Revoking a family link: a member their own, an admin any. The server's own client writes only the revoked time, and
// only on a link that is still live. The family side sees the end on its very next request (tested on the database).
const me = "00000000-0000-4000-8000-0000000010b1";
const linkId = "00000000-0000-4000-8000-0000000010a1";
let signedIn: boolean;
let member: ReturnType<typeof fakeMember>;
let service: ReturnType<typeof fakeService>;
let answer: FakeReply;

vi.mock("@/lib/http", async () => ({
  json: (await vi.importActual<typeof import("@/lib/responses")>("@/lib/responses")).json,
  authedClient: async () =>
    signedIn ? { client: member.client, userId: me, email: null } : { error: Response.json({ error: "sign in" }, { status: 401 }) },
}));
vi.mock("@/lib/family-service", () => ({ familyService: () => service.client, familySecret: () => "secret" }));

beforeEach(() => {
  signedIn = true;
  member = fakeMember({ status: "vouched", role: "alumnus" });
  answer = { data: [{ id: linkId }] };
  service = fakeService(() => answer);
});

const revoke = (id = linkId) =>
  POST(new Request(`https://ajinkyans.test/api/v1/shares/${id}/revoke`, { method: "POST" }), { params: Promise.resolve({ id }) });

describe("revoking a family link", () => {
  it("revokes the member's own live link", async () => {
    const response = await revoke();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const steps = service.queries[0]?.steps ?? [];
    expect(service.queries[0]?.table).toBe("share_links");
    expect(steps).toContainEqual(["eq", "id", linkId]);
    expect(steps).toContainEqual(["eq", "created_by", me]);
    expect(steps).toContainEqual(["is", "revoked_at", null]);
    const update = steps.find(([step]) => step === "update")?.[1] as Record<string, unknown>;
    expect(Object.keys(update)).toEqual(["revoked_at"]);
  });

  it("lets an admin revoke anyone's link", async () => {
    member = fakeMember({ status: "vouched", role: "admin" });
    expect((await revoke()).status).toBe(200);
    expect(service.queries[0]?.steps).not.toContainEqual(["eq", "created_by", me]);
  });

  it("finds nothing for someone else's link, one already revoked, or an id that is not an id", async () => {
    answer = { data: [] };
    const response = await revoke();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: apiErrors.notFound });
    const before = service.queries.length;
    expect((await revoke("../../glance")).status).toBe(404);
    expect(service.queries).toHaveLength(before);
  });

  it("answers 401 to a visitor and 403 to a member who cannot open the archive, touching no link", async () => {
    signedIn = false;
    expect((await revoke()).status).toBe(401);
    signedIn = true;
    member = fakeMember({ status: "pending", role: "admin" });
    expect((await revoke()).status).toBe(403);
    expect(service.queries).toEqual([]);
  });

  it("answers 503 when the database fails", async () => {
    answer = "throws";
    expect((await revoke()).status).toBe(503);
  });
});
