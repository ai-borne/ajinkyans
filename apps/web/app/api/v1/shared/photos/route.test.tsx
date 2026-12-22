import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { SHARE_COOKIE } from "@/lib/family-cookie";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { GET } from "./route";

// A family visitor's list of photographs: one page of the link the cookie names, newest posted first, from the
// database's own rule. Only the photograph's own facts leave the server, never a member's name, tag or number.
const hash = "ab".repeat(32);
const photo = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const card = {
  id: photo, uploader_username: "Ravi", capture_year: 1998, capture_on: null, decade: 1990, batch_year: 1998,
  house: null, occasion: null, occasion_note: null, created_at: "2026-12-20T10:00:00Z", tagged_usernames: ["Mira"],
};
let service: ReturnType<typeof fakeService> | null;
let listed: FakeReply;

vi.mock("@/lib/family-service", () => ({ familyService: () => service?.client ?? null }));

function reply(query: FakeQuery): FakeReply {
  if (query.rpc === "shared_photos") return listed;
  if (query.table === "photos") return { data: [{ id: photo, updated_at: "2026-12-20T10:00:00.123456+00:00", width: 800, height: 600, moderation_status: "clear" }] };
  return { data: null };
}

beforeEach(() => {
  listed = { data: [card] };
  service = fakeService(reply);
});

const list = (query = "", cookie: string | null = `${SHARE_COOKIE}=${hash}`) =>
  GET(new Request(`https://ajinkyans.test/api/v1/shared/photos${query}`, { headers: cookie ? { cookie } : {} }));

describe("the shared list", () => {
  it("asks the database's rule for one page with the cookie's hash, and sends only the photograph's own facts", async () => {
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = (await response.json()) as { photos: Record<string, unknown>[] };
    expect(body.photos).toEqual([
      expect.objectContaining({ id: photo, uploader_username: "", tagged_usernames: [], uploader_id: "", uploader_school_number: "", width: 800 }),
    ]);
    expect(JSON.stringify(body)).not.toMatch(/Ravi|Mira/);
    expect(service!.queries[0]).toMatchObject({ rpc: "shared_photos", args: { p_token_hash: hash, p_cursor_created_at: null, p_cursor_id: null, p_limit: PHOTO_PAGE_SIZE } });
  });

  it("pages by posted time and id, and refuses a half or bad cursor", async () => {
    await list(`?createdAt=${encodeURIComponent(card.created_at)}&id=${photo}`);
    expect(service!.queries[0]?.args).toMatchObject({ p_cursor_created_at: card.created_at, p_cursor_id: photo });
    for (const bad of [`?id=${photo}`, "?createdAt=2026-12-20T10:00:00Z", "?createdAt=soon&id=x"]) {
      const response = await list(bad);
      expect(response.status, bad).toBe(400);
    }
  });

  it("answers 401 with no cookie, or one that is not a hash, before asking anything", async () => {
    for (const cookie of [null, `${SHARE_COOKIE}=nope`, `aj_glance=${hash}`]) {
      const response = await list("", cookie);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: apiErrors.familyLinkDenied });
    }
    expect(service!.queries).toEqual([]);
  });

  it("answers 503 when the database fails or the server's client is not there", async () => {
    listed = { error: { message: "boom" } };
    expect((await list()).status).toBe(503);
    service = null;
    expect((await list()).status).toBe(503);
  });
});
