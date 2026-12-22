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
const calm = { answers: Object.fromEntries(["sexual", "nudity", "violence"].map((kind) => [kind, { type: "noul", noul: 0 }])) };

beforeEach(() => {
  held.clear();
  outside.turnstile.mockClear();
  outside.mark.mockClear();
  service = fakeService((query: FakeQuery) => {
    if (query.rpc === "upload_burst_count") return { data: 0 };
    if (query.table === "profiles") return { data: { status: "vouched" } };
    return { data: null };
  });
  outside.env = {
    TURNSTILE_SECRET: "secret",
    TURNSTILE_HOSTNAMES: "example.test",
    PHOTOS_BUCKET: { put: async (key: string, body: unknown) => void held.set(key, body), delete: async () => undefined },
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
    expect([response.status, await response.json()]).toEqual([403, { error: apiErrors.uploadCheckFailed }]);
    expect(held.size).toBe(0);
  });
});
