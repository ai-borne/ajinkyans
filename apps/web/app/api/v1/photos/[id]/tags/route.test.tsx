import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, schemaMessages } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { POST } from "./route";

// The real route and database client over a made-up database that answers a repeated number as Postgres does: the whole request is
// refused, unless it asked for numbers already there to be passed over. That the database allows this to a member is proved in
// packages/core (photo-tag-limit.integration.test.ts).
const PHOTO = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const world = vi.hoisted(() => ({ tags: new Set<string>(), refusal: null as { code: string; message: string } | null, emailed: 0, tagger: "", saving: [] as string[] }));

const answer = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function database(input: string | URL | Request, init?: RequestInit) {
  const request = new Request(input, init);
  if (world.refusal) return answer(world.refusal, 400);
  const rows = [(await request.json()) as unknown].flat() as { school_number: string }[];
  const passesOver =
    request.headers.get("prefer")?.includes("resolution=ignore-duplicates") && new URL(request.url).searchParams.get("on_conflict") === "photo_id,school_number";
  world.saving = rows.map((row) => row.school_number);
  if (!passesOver && rows.some((row) => world.tags.has(row.school_number))) return answer({ code: DB_ERROR_CODES.duplicate, message: "duplicate key" }, 409);
  const added = rows.filter((row) => !world.tags.has(row.school_number));
  if (world.tags.size + added.length > MAX_TAGS_PER_PHOTO) return answer({ code: DB_ERROR_CODES.tagsFull, message: "this photograph cannot take more tags" }, 400);
  for (const row of added) world.tags.add(row.school_number);
  // As Postgres does: what comes back is only what was added, and only when it is asked for.
  const wanted = request.headers.get("prefer")?.includes("return=representation");
  return answer(wanted ? added.map(({ school_number }) => ({ school_number })) : null, 201);
}

vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () => ({ client: createClient("https://database.test", "anon", { global: { fetch: database }, auth: { persistSession: false } }), userId: "u1" }),
}));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({}), siteUrl: () => "https://example.test" }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));
vi.mock("@/lib/tag-email-service", () => ({ tagEmailService: () => null }));
vi.mock("@/lib/tags", () => ({ deliverTagEmails: async (_service: unknown, _env: unknown, job: { tagger: { userId: string } }) => void Object.assign(world, { emailed: world.emailed + 1, tagger: job.tagger.userId }) }));

async function tag(schoolNumbers: string) {
  const request = new Request(`http://localhost/api/v1/photos/${PHOTO}/tags`, { method: "POST", body: JSON.stringify({ schoolNumbers }) });
  const response = await POST(request, { params: Promise.resolve({ id: PHOTO }) });
  return { status: response.status, body: (await response.json()) as { saved?: string[]; skipped?: string[]; error?: string } };
}

beforeEach(() => Object.assign(world, { tags: new Set(["1204"]), refusal: null, emailed: 0 }));

describe("adding school numbers to a photograph", () => {
  it("saves the new ones when one of those sent is already there, and says which were saved and which were already there", async () => {
    expect(await tag("1204, 1188, 1190")).toEqual({ status: 200, body: { saved: ["1188", "1190"], skipped: ["1204"] } });
    expect([...world.tags].sort()).toEqual(["1188", "1190", "1204"]);
    expect(world.emailed).toBe(1);
    expect(world.tagger).toBe("u1");
  });

  it("says nothing was saved when every number sent is already there", async () => {
    expect(await tag("1204")).toEqual({ status: 200, body: { saved: [], skipped: ["1204"] } });
  });

  it("keeps every new number when two requests arrive at once with some in common", async () => {
    const both = await Promise.all([tag("1188, 1190"), tag("1190, 1192")]);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    // The number both sent is saved by one of them, and the other is told it was already there.
    expect(both.flatMap(({ body }) => body.saved).sort()).toEqual(["1188", "1190", "1192"]);
    expect(both.flatMap(({ body }) => body.skipped)).toEqual(["1190"]);
    expect([...world.tags].sort()).toEqual(["1188", "1190", "1192", "1204"]);
  });

  // Two requests that save the same numbers in opposite orders wait for each other until the database gives one up.
  it("saves in one order however they were typed, so two requests at once never stop each other", async () => {
    await tag("1192 1188 1190");
    expect(world.saving).toEqual(["1188", "1190", "1192"]);
  });

  it("still refuses to pass the limit, in the same words, whether the numbers alone are too many or only with those already there", async () => {
    const limit = { status: 400, body: { error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO) } };
    expect(await tag(Array.from({ length: MAX_TAGS_PER_PHOTO }, (_, n) => String(4000 + n)).join(","))).toEqual(limit);
    expect(await tag(Array.from({ length: MAX_TAGS_PER_PHOTO + 1 }, (_, n) => String(4000 + n)).join(","))).toEqual(limit);
    expect((await tag(["1204", ...Array.from({ length: MAX_TAGS_PER_PHOTO - 1 }, (_, n) => String(4000 + n))].join(","))).status).toBe(200);
    expect(await tag("1188")).toEqual(limit);
  });

  it("answers any other database error in the app's own words, and emails nobody", async () => {
    for (const code of ["42501", "23503", "XX000", DB_ERROR_CODES.duplicate]) {
      world.refusal = { code, message: 'new row violates row-level security policy for table "photo_tags"' };
      expect(await tag("1188")).toEqual({ status: 400, body: { error: copy.photo.tagFailed } });
    }
    expect(world.emailed).toBe(0);
  });

  it("reports numbers that could not be saved, with the database's code and none of its words, but not a full photograph", async () => {
    world.refusal = { code: "42501", message: "permission denied for 1188" };
    expect((await tag("1188")).status).toBe(400);
    expect(vi.mocked(reportServerError).mock.calls).toEqual([[{ area: "tags", step: "save", code: "42501" }]]);
    vi.mocked(reportServerError).mockClear();
    world.refusal = { code: DB_ERROR_CODES.tagsFull, message: "full" };
    await tag("1188");
    expect(reportServerError).not.toHaveBeenCalled();
  });
});
