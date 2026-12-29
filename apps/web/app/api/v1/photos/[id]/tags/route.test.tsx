import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, schemaMessages, SLOW_DOWN_CODE } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { reportServerError } from "@/lib/diagnostics-server";
import { DELETE, POST } from "./route";

// The real route and database client over a made-up database that answers a repeated number as Postgres does: the whole request is
// refused, unless it asked for numbers already there to be passed over. That the database allows this to a member is proved in
// packages/core (photo-tag-limit.integration.test.ts).
const PHOTO = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const world = vi.hoisted(() => ({ tags: new Set<string>(), refusal: null as { code: string; message: string } | null, emailed: 0, tagger: "", saving: [] as string[],
  signedIn: true, member: { status: "vouched", role: "alumnus" } as { status: string; role: string } | null, vouching: true, asked: [] as [string, unknown][], removal: { body: null as unknown, status: 200 } }));

const answer = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function database(input: string | URL | Request, init?: RequestInit) {
  const request = new Request(input, init);
  const { pathname } = new URL(request.url);
  if (pathname.endsWith("/profiles")) return answer(world.member ? [world.member] : []);
  if (pathname.endsWith("/rpc/vouching_enabled")) return answer(world.vouching);
  if (pathname.includes("/rpc/")) {
    world.asked.push([pathname.split("/").at(-1)!, await request.json()]);
    return answer(world.removal.body, world.removal.status);
  }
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
  authedClient: async () => (!world.signedIn ? { error: Response.json({}, { status: 401 }) } : { client: createClient("https://database.test", "anon", { global: { fetch: database }, auth: { persistSession: false } }), userId: "u1" }),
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

beforeEach(() => Object.assign(world, { tags: new Set(["1204"]), refusal: null, emailed: 0, signedIn: true, member: { status: "vouched", role: "alumnus" }, vouching: true, asked: [], removal: { body: null, status: 200 } }));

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

describe("taking a tag off a photograph", () => {
  const TAG = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
  async function untag(body: unknown = { tagId: TAG }, photo = PHOTO) {
    const request = new Request(`http://localhost/api/v1/photos/${photo}/tags`, { method: "DELETE", body: typeof body === "string" ? body : JSON.stringify(body) });
    const response = await DELETE(request, { params: Promise.resolve({ id: photo }) });
    return { status: response.status, body: (await response.json()) as unknown };
  }
  const answers = (body: unknown, status = 200) => Object.assign(world, { removal: { body, status } });
  const failed = { error: copy.photo.tagRemoveFailed };
  beforeEach(() => vi.mocked(reportServerError).mockClear());

  it("asks the database for that tag of that photograph, and says when it is gone", async () => {
    answers(TAG);
    expect(await untag()).toEqual({ status: 200, body: { ok: true } });
    expect(world.asked).toEqual([["remove_tag", { p_photo_id: PHOTO, p_tag_id: TAG }]]);
  });

  it("asks nothing for a visitor, somebody without a profile, or a member who is not confirmed", async () => {
    answers(TAG);
    world.signedIn = false;
    expect((await untag()).status).toBe(401);
    world.signedIn = true;
    for (const member of [null, { status: "pending", role: "alumnus" }]) {
      world.member = member;
      expect(await untag()).toEqual({ status: 403, body: { error: apiErrors.forbidden } });
    }
    expect(world.asked).toEqual([]);
    // While vouching is off, everybody with a profile is let in.
    world.vouching = false;
    expect((await untag()).status).toBe(200);
  });

  it("asks nothing when either id is not one", async () => {
    for (const body of [{}, { tagId: "1204" }, { tagId: [TAG] }, "not json", null]) expect(await untag(body)).toEqual({ status: 400, body: failed });
    expect(await untag({ tagId: TAG }, "1")).toEqual({ status: 400, body: failed });
    expect(world.asked).toEqual([]);
  });

  it("gives one answer for a tag that is not theirs to remove and one that is not there, and reports neither", async () => {
    answers(null);
    expect(await untag()).toEqual({ status: 403, body: failed });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it("says that the hour is full, in its own words", async () => {
    answers({ code: SLOW_DOWN_CODE, message: "too many tags removed in an hour" }, 429);
    expect(await untag()).toEqual({ status: 429, body: { error: apiErrors.tooManyTagRemovals } });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it("reports any other database error with its code and none of its words", async () => {
    answers({ code: "42883", message: "function remove_tag for 1188 does not exist" }, 404);
    expect(await untag()).toEqual({ status: 400, body: failed });
    expect(vi.mocked(reportServerError).mock.calls).toEqual([[{ area: "tags", step: "remove", code: "42883" }]]);
  });
});
