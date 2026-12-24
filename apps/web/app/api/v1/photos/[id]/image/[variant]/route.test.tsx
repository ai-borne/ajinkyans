// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_FOR, photoImagePath, photoVersion, type PhotoImageVariant } from "@ajinkyans/core";
import { PHOTO_LINK_SECONDS, withPhotoLinks } from "@/lib/photo-link";
import { photoObjectKeys } from "@/lib/r2";
import { toCards } from "@/screen-test/fake-feed";
import { fakeService } from "@/screen-test/fake-service";
import { photoCard } from "@/screen-test/photo-card";
import { GET } from "./route";

// Integration: the member's image route with the real storage code on a made-up bucket.
const photo = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const keys = photoObjectKeys(photo);
let row: Record<string, unknown> | null;
let signedIn: boolean;
let asked: string[];
let lookups: number;
let member: string;
let edge: Map<string, Response>;

const MEMBER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const UPLOADER = "33333333-3333-4333-8333-333333333333";
const SECRET = "made-up-link-secret-for-this-test-only";

const worker = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock("@/lib/env", () => ({ workerEnv: () => worker.env, afterResponse: () => undefined }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () =>
    signedIn
      ? { client: fakeService(() => ((lookups += 1), { data: row })).client, userId: member, email: null }
      : { error: Response.json({ error: "sign in" }, { status: 401 }) },
}));

beforeEach(() => {
  row = { display_key: keys.display, thumb_key: keys.thumb, master_key: keys.master, updated_at: updatedAt, uploader_id: UPLOADER };
  signedIn = true;
  asked = [];
  lookups = 0;
  member = MEMBER;
  edge = new Map();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (name: string) => edge.get(name)?.clone(),
      put: async (name: string, copy: Response) => void edge.set(name, new Response(await copy.arrayBuffer(), copy)),
    }),
  });
  worker.env = {
    PHOTOS_BUCKET: {
      get: async (key: string) => {
        asked.push(key);
        return { body: new Response("picture").body!, httpEtag: '"abc"', size: 7 };
      },
    },
    PHOTO_LINK_SECRET: SECRET,
    R2_ACCOUNT_ID: "account",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "ajinkyans-photos",
  };
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("storage must not be reached over the web"));
});

afterEach(() => vi.unstubAllGlobals());

const image = (variant: string, query = "") =>
  GET(new Request(`https://ajinkyans.test/api/v1/photos/${photo}/image/${variant}${query}`), { params: Promise.resolve({ id: photo, variant }) });

describe("a member's picture", () => {
  it("comes from the bound bucket, never over the web, even while old R2 keys are still set", async () => {
    const response = await image("thumb");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("picture");
    expect(response.headers.get("etag")).toBe('"abc"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(asked).toEqual([keys.thumb]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("is marked as the signed-in member's to keep, with who added it, only at its current version", async () => {
    const current = await image("thumb", `?v=${photoVersion(updatedAt)}`);
    expect([DEVICE_PHOTO_FOR, DEVICE_PHOTO_BY].map((name) => current.headers.get(name))).toEqual([MEMBER, UPLOADER]);
    expect((await image("thumb")).headers.get(DEVICE_PHOTO_FOR)).toBeNull();
  });

  it("reads nothing from storage for a visitor, a photograph the member may not see, or a key that is not its own", async () => {
    signedIn = false;
    expect((await image("thumb")).status).toBe(401);
    signedIn = true;
    row = null;
    expect((await image("thumb")).status).toBe(404);
    row = { display_key: "photos/other/display.jpg", thumb_key: "photos/other/thumb.jpg", master_key: "backups/dump", updated_at: null };
    for (const variant of ["thumb", "display", "master"]) expect((await image(variant)).status).toBe(404);
    expect(asked).toEqual([]);
  });
});

describe("a member's picture asked for by a signed link", () => {
  // The address a card's picture loads from, signed for this member at this moment.
  async function linked(forMember: string, variant: PhotoImageVariant = "thumb", signedAt = Date.now()) {
    const [card] = toCards([{ ...photoCard(photo, { uploader_id: UPLOADER, updated_at: updatedAt }), moderation_status: "clear" }]);
    const [signed] = await withPhotoLinks(SECRET, forMember, [card!], signedAt);
    expect(signed!.link).toBeTruthy();
    return new URL(photoImagePath(photo, variant, photoVersion(updatedAt), signed!.link), "https://ajinkyans.test").search;
  }

  it("makes no database call, and is marked for the device as before", async () => {
    row = null;
    for (const variant of ["thumb", "display"] as const) {
      const response = await image(variant, await linked(MEMBER, variant));
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("picture");
      expect([DEVICE_PHOTO_FOR, DEVICE_PHOTO_BY].map((name) => response.headers.get(name))).toEqual([MEMBER, UPLOADER]);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(lookups).toBe(0);
  });

  it("asks the database when the link is another member's, changed or run out, and its answer stands", async () => {
    const good = await linked(MEMBER);
    const spoiled = [
      await linked(OTHER),
      good.replace(/sig=./, (start) => (start.endsWith("0") ? "sig=1" : "sig=0")),
      good.replace(UPLOADER, OTHER),
      good.replace(/v=\d/, "v=9"),
      good.replace(/until=(\d+)/, (_, until) => `until=${Number(until) + 1}`),
      await linked(MEMBER, "thumb", Date.now() - PHOTO_LINK_SECONDS * 1000),
    ];
    for (const query of spoiled) {
      expect(query).not.toBe(good);
      const asOf = lookups;
      expect((await image("thumb", query)).status).toBe(200);
      const allowed = row;
      row = null;
      expect((await image("thumb", query)).status).toBe(404);
      row = allowed;
      expect(lookups).toBe(asOf + 2);
    }
  });

  it("never opens the original", async () => {
    row = null;
    const proof = await linked(MEMBER);
    expect((await image("master", proof)).status).toBe(404);
    expect(lookups).toBe(1);
    expect(asked).toEqual([]);
  });

  it("is nothing without a sign-in", async () => {
    signedIn = false;
    expect((await image("thumb", await linked(MEMBER))).status).toBe(401);
    expect([lookups, asked, edge.size]).toEqual([0, [], 0]);
  });

  it("asks the database for every picture while the secret is not set", async () => {
    const query = await linked(MEMBER);
    delete worker.env.PHOTO_LINK_SECRET;
    expect((await image("thumb", query)).status).toBe(200);
    expect(lookups).toBe(1);
  });

  it("is sent to the next member from the edge, under a name with no member and no signature, and only by their own link", async () => {
    await (await image("thumb", await linked(MEMBER))).text();
    await vi.waitFor(() => expect(edge.size).toBe(1));
    expect([...edge.keys()][0]).toMatch(new RegExp(`/thumb/${photo}/${photoVersion(updatedAt)}$`));
    expect(asked).toEqual([keys.thumb]);
    member = OTHER;
    row = null;
    // The first member's link is no use to the second, though the copy is there.
    expect((await image("thumb", await linked(MEMBER))).status).toBe(404);
    const response = await image("thumb", await linked(OTHER));
    expect(await response.text()).toBe("picture");
    expect(response.headers.get(DEVICE_PHOTO_FOR)).toBe(OTHER);
    expect(asked).toEqual([keys.thumb]);
  });
});
