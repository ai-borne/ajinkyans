import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_COOKIE } from "@/lib/family-cookie";
import { photoObjectKeys } from "@/lib/r2";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { GET } from "./route";

// A family visitor's picture: only the thumbnail or the screen-size copy, only of a photograph the cookie's live link
// shows (asked of the database's one rule), with the same private headers as every photograph.
const hash = "ab".repeat(32);
const photo = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
let shows: boolean;
let read: string[];
let service: ReturnType<typeof fakeService>;

vi.mock("@/lib/env", () => ({ workerEnv: () => ({}) }));
vi.mock("@/lib/family-service", () => ({ familyService: () => service.client }));
vi.mock("@/lib/r2", async () => {
  const actual = await vi.importActual<typeof import("@/lib/r2")>("@/lib/r2");
  return {
    ...actual,
    getPhotoObject: async (_env: unknown, key: string) => {
      read.push(key);
      return { body: new Response("picture").body!, etag: "abc", size: 7 };
    },
  };
});

function reply(query: FakeQuery): FakeReply {
  if (query.rpc === "share_link_shows") return { data: shows };
  if (query.table === "photos") {
    const keys = photoObjectKeys(photo);
    return { data: { display_key: keys.display, thumb_key: keys.thumb, master_key: keys.master, updated_at: null } };
  }
  return { data: null };
}

beforeEach(() => {
  shows = true;
  read = [];
  service = fakeService(reply);
});

const image = (variant: string, cookie: string | null = `${SHARE_COOKIE}=${hash}`, id = photo) =>
  GET(new Request(`https://ajinkyans.test/api/v1/shared/photos/${id}/image/${variant}`, { headers: cookie ? { cookie } : {} }), {
    params: Promise.resolve({ id, variant }),
  });

describe("a shared picture", () => {
  it("serves the screen-size copy of a photograph the link shows, privately, with its tag and no sniffing", async () => {
    const response = await image("display");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toMatch(/^private/);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("etag")).toBe('"abc"');
    expect(service.queries[0]).toMatchObject({ rpc: "share_link_shows", args: { p_token_hash: hash, p_photo_id: photo } });
    expect(read).toEqual([photoObjectKeys(photo).display]);
  });

  it("never serves the original, and refuses before asking anything", async () => {
    expect((await image("master")).status).toBe(400);
    expect(service.queries).toEqual([]);
    expect(read).toEqual([]);
  });

  it("answers 401 with no cookie and 404 for a photograph outside the link, reading no file", async () => {
    expect((await image("thumb", null)).status).toBe(401);
    shows = false;
    expect((await image("thumb")).status).toBe(404);
    expect(service.queries.some((query) => query.table === "photos")).toBe(false);
    expect(read).toEqual([]);
  });
});
