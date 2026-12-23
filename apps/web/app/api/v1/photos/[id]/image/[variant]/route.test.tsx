// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_FOR, photoVersion } from "@ajinkyans/core";
import { photoObjectKeys } from "@/lib/r2";
import { fakeService } from "@/screen-test/fake-service";
import { GET } from "./route";

// Integration: the member's image route with the real storage code on a made-up bucket.
const photo = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const keys = photoObjectKeys(photo);
let row: Record<string, unknown> | null;
let signedIn: boolean;
let asked: string[];

const worker = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock("@/lib/env", () => ({ workerEnv: () => worker.env }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () =>
    signedIn
      ? { client: fakeService(() => ({ data: row })).client, userId: "u1", email: null }
      : { error: Response.json({ error: "sign in" }, { status: 401 }) },
}));

beforeEach(() => {
  row = { display_key: keys.display, thumb_key: keys.thumb, master_key: keys.master, updated_at: updatedAt, uploader_id: "u2" };
  signedIn = true;
  asked = [];
  worker.env = {
    PHOTOS_BUCKET: {
      get: async (key: string) => {
        asked.push(key);
        return { body: new Response("picture").body!, httpEtag: '"abc"', size: 7 };
      },
    },
    R2_ACCOUNT_ID: "account",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "ajinkyans-photos",
  };
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("storage must not be reached over the web"));
});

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
    expect([DEVICE_PHOTO_FOR, DEVICE_PHOTO_BY].map((name) => current.headers.get(name))).toEqual(["u1", "u2"]);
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
