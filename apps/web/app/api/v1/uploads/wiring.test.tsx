// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { photoObjectKeys } from "@/lib/r2";
import { savedId, uploadRequest } from "@/lib/upload-photo-fixtures";
import { fakeService, type FakeQuery } from "@/screen-test/fake-service";
import { POST } from "./route";

// The steps of an upload are tested in lib/upload-photo.test.ts. This runs the route itself, to show that it hands those
// steps the real storage, bot check, photo check and decision mark, each with the right settings.
const outside = vi.hoisted(() => ({
  env: {} as Record<string, unknown>,
  turnstile: vi.fn(async (_input: unknown) => true),
  mark: vi.fn(async (_env: unknown, _id: string, _status: string) => undefined),
}));
let service: ReturnType<typeof fakeService>;

vi.mock("@/lib/env", () => ({ workerEnv: () => outside.env, siteUrl: () => "https://example.test" }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: outside.turnstile }));
vi.mock("@/lib/mark-moderation", () => ({ markPhotoModeration: outside.mark }));
vi.mock("@/lib/tag-email-service", () => ({ tagEmailService: () => null }));
vi.mock("@/lib/http", () => ({
  clientIp: () => "192.0.2.1",
  authedClient: async () => ({ client: service.client, userId: savedId, email: null }),
}));

const held = new Map<string, unknown>();
let failing: string | null;
const calm = { answers: Object.fromEntries(["sexual", "nudity", "violence"].map((kind) => [kind, { type: "noul", noul: 0 }])) };

beforeEach(() => {
  held.clear();
  failing = null;
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("storage must not be reached over the web"));
  outside.turnstile.mockClear();
  outside.mark.mockClear();
  service = fakeService((query: FakeQuery) => {
    if (query.rpc === "upload_burst_count") return { data: 0 };
    if (query.rpc === "join_post") return { data: savedId };
    if (query.table === "profiles") return { data: { status: "vouched" } };
    return { data: null };
  });
  outside.env = {
    TURNSTILE_SECRET: "secret",
    TURNSTILE_HOSTNAMES: "example.test",
    PHOTOS_BUCKET: {
      put: async (key: string, body: unknown) => {
        if (failing && key.endsWith(failing)) throw new Error("down");
        held.set(key, body);
      },
      delete: async (keys: string[]) => keys.forEach((key) => held.delete(key)),
    },
    // Still set, as in a developer's own .dev.vars. The route must use the bucket all the same.
    R2_ACCOUNT_ID: "account",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "ajinkyans-photos",
    AI: { run: async () => calm },
  };
});

describe("POST /api/v1/uploads", () => {
  it("checks for a bot, stores the three files, scores them and marks the photograph", async () => {
    const response = await POST(uploadRequest());
    const body = (await response.json()) as { id: string; moderation: string };
    expect([response.status, body.moderation]).toEqual([200, "clear"]);
    expect([...held.keys()].sort()).toEqual(Object.values(photoObjectKeys(body.id)).sort());
    expect(outside.turnstile).toHaveBeenCalledWith({
      token: "token",
      action: "upload",
      secret: "secret",
      hostnames: "example.test",
      remoteIp: "192.0.2.1",
    });
    expect(outside.mark).toHaveBeenCalledWith(outside.env, body.id, "clear");
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("removes the other files from the bucket when one cannot be stored", async () => {
    failing = "master.jpg";
    const response = await POST(uploadRequest());
    expect([response.status, await response.json()]).toEqual([503, { error: apiErrors.storage }]);
    expect(held.size).toBe(0);
  });

  it("holds the photograph when the worker has no photo check", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    delete outside.env.AI;
    const response = await POST(uploadRequest());
    expect(await response.json()).toMatchObject({ moderation: "quarantined" });
  });

  it("stores nothing when the bot check fails", async () => {
    outside.turnstile.mockResolvedValueOnce(false);
    const response = await POST(uploadRequest());
    expect([response.status, await response.json()]).toEqual([403, { error: apiErrors.uploadCheckFailed, reason: "bot-check" }]);
    expect(held.size).toBe(0);
  });
});
