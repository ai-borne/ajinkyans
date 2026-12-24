import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { SHARE_COOKIE } from "@/lib/family-cookie";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { photoCard } from "@/screen-test/photo-card";
import { postOf } from "@/screen-test/photo-post";
import { GET } from "./route";

// A family visitor's list of posts: one page of the link the cookie names, newest posted first, from the
// database's own rule. Only a post's own facts leave the server, never a member's name, tag or number.
const hash = "ab".repeat(32);
const photo = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const post = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9d01";
// More than the database's rule answers with, so a name that did slip through is seen to stop here.
const row = {
  ...postOf([photoCard(photo, { tagged_usernames: ["Mira"], width: 800, height: 600 })], { id: post, uploader_username: "Ravi", created_at: "2026-12-20T10:00:00Z", photo_count: 3 }),
};
let service: ReturnType<typeof fakeService> | null;
let listed: FakeReply;

vi.mock("@/lib/family-service", () => ({ familyService: () => service?.client ?? null }));

function reply(query: FakeQuery): FakeReply {
  if (query.rpc === "shared_posts") return listed;
  return { data: null };
}

beforeEach(() => {
  listed = { data: [row] };
  service = fakeService(reply);
});

const list = (query = "", cookie: string | null = `${SHARE_COOKIE}=${hash}`) =>
  GET(new Request(`https://ajinkyans.test/api/v1/shared/photos${query}`, { headers: cookie ? { cookie } : {} }));

describe("the shared list", () => {
  it("asks the database's rule for one page with the cookie's hash, and sends only the photograph's own facts", async () => {
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = (await response.json()) as { posts: Record<string, unknown>[] };
    expect(body.posts).toEqual([
      expect.objectContaining({ id: post, uploader_username: "", tagged_usernames: [], uploader_id: "", photo_count: 3, photos: [expect.objectContaining({ id: photo, width: 800 })] }),
    ]);
    expect(JSON.stringify(body)).not.toMatch(/Ravi|Mira/);
    expect(service!.queries[0]).toMatchObject({ rpc: "shared_posts", args: { p_token_hash: hash, p_cursor_created_at: null, p_cursor_id: null, p_limit: PHOTO_PAGE_SIZE } });
  });

  it("pages by posted time and id, and refuses a half or bad cursor", async () => {
    await list(`?createdAt=${encodeURIComponent(row.created_at)}&id=${photo}`);
    expect(service!.queries[0]?.args).toMatchObject({ p_cursor_created_at: row.created_at, p_cursor_id: photo });
    for (const bad of [`?id=${photo}`, "?createdAt=2026-12-20T10:00:00Z", "?createdAt=soon&id=x"]) {
      const response = await list(bad);
      expect(response.status, bad).toBe(400);
    }
  });

  it("answers one whole post by its id, still through the link's own rule, and refuses anything else asked for", async () => {
    await list(`?post=${post}`);
    expect(service!.queries[0]).toMatchObject({ rpc: "shared_posts", args: { p_token_hash: hash, p_post_id: post } });
    for (const bad of ["?post=x", `?post=${post}&id=${photo}`, "?mine=1", "?batch=1998"]) expect((await list(bad)).status, bad).toBe(400);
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
