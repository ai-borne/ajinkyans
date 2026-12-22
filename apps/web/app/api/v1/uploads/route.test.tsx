// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { photoObjectKeys } from "@/lib/r2";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { POST } from "./route";

// Integration: the real upload route and the real storage code on a made-up bucket. The sign-in, the bot check, the
// encoder and the database are stand-ins. It pins how the three files reach storage and what is left after a failure.
const encoded = { thumb: new Uint8Array([1]), display: new Uint8Array([2]), master: new Uint8Array([3]), width: 40, height: 30 };
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const MASTER = /master/;

let failing: RegExp | null;
let insertError: { code: string; message: string } | null;
let held: Map<string, unknown>;
let most: number;
let service: ReturnType<typeof fakeService>;
let human: boolean;

// Every old key is still set, as in a developer's own .dev.vars. The route must use the binding all the same.
const worker = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock("@/lib/env", () => ({ workerEnv: () => worker.env, siteUrl: () => "https://ajinkyans.test" }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: async () => human }));
vi.mock("@/lib/image-encode", () => ({ encodePhoto: async () => encoded }));
vi.mock("@/lib/mark-moderation", () => ({ markPhotoModeration: async () => undefined }));
vi.mock("@/lib/tag-email-service", () => ({ tagEmailService: () => null }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  clientIp: () => null,
  authedClient: async () => ({ client: service.client, userId: "u1", email: null }),
}));

function reply(query: FakeQuery): FakeReply {
  if (query.rpc === "vouching_enabled") return { data: false };
  if (query.rpc === "upload_burst_count") return { data: 0 };
  if (query.table === "profiles") return { data: { status: "vouched" } };
  if (query.table === "photos" && query.steps[0]?.[0] === "insert") return { error: insertError };
  return { data: null };
}

function bucket() {
  let open = 0;
  return {
    put: async (key: string, body: unknown) => {
      open += 1;
      most = Math.max(most, open);
      await new Promise((resolve) => setTimeout(resolve, 2));
      open -= 1;
      if (failing?.test(key)) throw new Error("down");
      held.set(key, body);
    },
    delete: async (keys: string[]) => {
      for (const key of keys) held.delete(key);
    },
  };
}

beforeEach(() => {
  failing = null;
  insertError = null;
  held = new Map();
  most = 0;
  human = true;
  service = fakeService(reply);
  worker.env = {
    PHOTOS_BUCKET: bucket(),
    R2_ACCOUNT_ID: "account",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "ajinkyans-photos",
  };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("storage must not be reached over the web"));
});

function upload() {
  const form = new FormData();
  form.set("file", new File([jpeg], "a.jpg", { type: "image/jpeg" }));
  return POST(new Request("https://ajinkyans.test/api/v1/uploads", { method: "POST", body: form }));
}

const inserted = () => service.queries.find((query) => query.table === "photos" && query.steps[0]?.[0] === "insert");

describe("upload route storage", () => {
  it("writes the three files to the bound bucket at the same time, never over the web, then saves their keys", async () => {
    const response = await upload();
    expect(response.status).toBe(200);
    const { id } = (await response.json()) as { id: string };
    const keys = photoObjectKeys(id);
    expect(Object.fromEntries(held)).toEqual({ [keys.thumb]: encoded.thumb, [keys.display]: encoded.display, [keys.master]: encoded.master });
    expect(most).toBe(3);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(inserted()?.steps[0]?.[1]).toMatchObject({ id, thumb_key: keys.thumb, display_key: keys.display, master_key: keys.master });
  });

  it("saves no photograph and leaves no file when one write fails", async () => {
    failing = MASTER;
    const response = await upload();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: apiErrors.storage });
    expect(held.size).toBe(0);
    expect(inserted()).toBeUndefined();
  });

  it("removes the three files when the database refuses the photograph", async () => {
    insertError = { code: "23514", message: "refused" };
    const response = await upload();
    expect(response.status).toBe(400);
    expect(held.size).toBe(0);
  });

  it("stores nothing when the bot check fails", async () => {
    human = false;
    expect((await upload()).status).toBe(403);
    expect(most).toBe(0);
  });
});
