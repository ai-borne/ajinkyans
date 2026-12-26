// @vitest-environment node
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, schemaMessages } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { memberFetch } from "@/lib/member-fetch";
import { POST as signOut } from "../../auth/sign-out/route";
import { POST as tag } from "./photos/[id]/tags/route";

// The real routes and the real session check. Only the sign-in service, the database and the browser's cookies are made up.
const { auth, cookies, inserted, refusal, tagged } = vi.hoisted(() => ({
  auth: { getUser: vi.fn(), signOut: vi.fn() },
  cookies: new Map<string, string>(),
  inserted: vi.fn(),
  refusal: { now: null as { code: string; message: string } | null },
  tagged: { now: [] as { school_number: string }[] },
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth,
    from: () => ({
      upsert: (rows: unknown[]) => (inserted(rows), { select: async () => ({ data: refusal.now ? null : [], error: refusal.now }) }),
      select: () => ({ eq: () => ({ limit: async () => ({ data: tagged.now, error: null }) }) }),
    }),
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [...cookies].map(([name, value]) => ({ name, value })), set: vi.fn(), delete: (name: string) => cookies.delete(name) }),
}));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ SUPABASE_URL: "https://db.test", SUPABASE_ANON_KEY: "anon" }), configured: () => true, siteUrl: () => "https://ajinkyans.test" }));
vi.mock("@/lib/tag-email-service", () => ({ tagEmailService: () => null }));

const member = { id: "0b0e8b2c-0000-4000-8000-000000000001", email: null };
const signedIn = { data: { user: member }, error: null };
const numbers = (count: number, from = 1000) => Array.from({ length: count }, (_, index) => String(from + index));
const askToTag = (schoolNumbers: string[]) =>
  tag(new Request("https://ajinkyans.test/api/v1/photos/p1/tags", { method: "POST", body: JSON.stringify({ schoolNumbers }) }), {
    params: Promise.resolve({ id: "p1" }),
  });

beforeEach(() => {
  auth.getUser.mockReset().mockResolvedValue(signedIn);
  auth.signOut.mockReset().mockResolvedValue({ error: null });
  inserted.mockReset();
  refusal.now = null;
  tagged.now = [];
  cookies.clear();
  for (const name of ["sb-db-auth-token.0", "sb-db-auth-token.1", "theme"]) cookies.set(name, "x");
});

describe("a member whose session could not be checked", () => {
  const during = async (error: Error) => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error });
    const sessionEnded = vi.fn();
    const answer = await memberFetch("/", undefined, { fetch: () => askToTag(["1204"]), sessionEnded });
    return { answer, sessionEnded };
  };

  it("is asked to try again, nothing is done, and nothing on the phone is wiped", async () => {
    const { answer, sessionEnded } = await during(new AuthRetryableFetchError("fetch failed", 0));
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ error: copy.errors.sessionNotChecked });
    expect(sessionEnded).not.toHaveBeenCalled();
    expect(inserted).not.toHaveBeenCalled();
  });

  it("is not a member whose session has ended, whose phone is wiped as before", async () => {
    const { answer, sessionEnded } = await during(new AuthApiError("revoked", 403, "session_not_found"));
    expect(answer.status).toBe(401);
    expect(sessionEnded).toHaveBeenCalledOnce();
  });
});

describe("tagging a photograph", () => {
  it("takes as many numbers as a new photograph may have, and no more", async () => {
    expect((await askToTag(numbers(MAX_TAGS_PER_PHOTO))).status).toBe(200);
    expect(inserted).toHaveBeenCalledOnce();
    const answer = await askToTag(numbers(MAX_TAGS_PER_PHOTO + 1));
    expect(answer.status).toBe(400);
    expect(await answer.json()).toEqual({ error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO) });
    expect(inserted).toHaveBeenCalledOnce();
  });

  it("counts the ones the photograph already has, but not one that is given again", async () => {
    tagged.now = numbers(MAX_TAGS_PER_PHOTO - 1).map((school_number) => ({ school_number }));
    expect((await askToTag(numbers(1, 5000))).status).toBe(200);
    expect((await askToTag(numbers(2, 5000))).status).toBe(400);
    expect((await askToTag(["1000", "5000"])).status).toBe(200);
  });

  it("says the same when the last place went to another request between the count and the save", async () => {
    refusal.now = { code: DB_ERROR_CODES.tagsFull, message: "the database's own words" };
    const answer = await askToTag(numbers(1));
    expect(answer.status).toBe(400);
    expect(await answer.json()).toEqual({ error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO) });
  });
});

describe("signing out", () => {
  const ask = () => signOut(new Request("https://ajinkyans.test/auth/sign-out", { method: "POST" }));

  it("leaves no session in the browser even when the sign-in service does not answer, and touches no other cookie", async () => {
    for (const failure of [() => Promise.resolve({ error: new AuthRetryableFetchError("down", 503) }), () => Promise.reject(new Error("down"))]) {
      cookies.set("sb-db-auth-token.0", "x");
      auth.signOut.mockImplementationOnce(failure);
      const answer = await ask();
      expect(answer.status).toBe(303);
      expect([...cookies.keys()]).toEqual(["theme"]);
    }
  });

  it("still ends the member's sessions everywhere, as before", async () => {
    await ask();
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "global" });
  });
});
