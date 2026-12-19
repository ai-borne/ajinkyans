import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_MAX } from "./constants";
import { fetchLikeSummary, likePhoto, unlikePhoto } from "./likes";
import type { CoreClient } from "./queries";

const a = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const b = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

type Answer = { data?: unknown; error?: unknown } | "throws";

// A stand-in for supabase-js that records every call, in order, and answers with what it is given.
function fake(answer: Answer) {
  const asked: unknown[][] = [];
  const settle = () => {
    if (answer === "throws") return Promise.reject(new Error("network"));
    return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["upsert", "delete", "eq"]) {
    builder[method] = (...args: unknown[]) => {
      asked.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => settle().then(resolve, reject);
  const client = {
    rpc: (name: string, args: unknown) => {
      asked.push(["rpc", name, args]);
      return settle();
    },
    from: (table: string) => {
      asked.push(["from", table]);
      return builder;
    },
  };
  return { client: client as unknown as CoreClient, asked };
}

const failures: Answer[] = [{ error: { message: "denied" } }, { data: [], error: { message: "denied" } }, "throws"];

describe("fetchLikeSummary", () => {
  it("asks photo_like_summary once with exactly the page's ids, and names each answer for the screen", async () => {
    const database = fake({ data: [{ photo_id: a, like_count: 3, liked_by_me: true }] });
    expect(await fetchLikeSummary(database.client, [a, b])).toEqual({
      ok: true,
      summaries: [{ photoId: a, likeCount: 3, likedByMe: true }],
    });
    expect(database.asked).toEqual([["rpc", "photo_like_summary", { p_photo_ids: [a, b] }]]);
  });

  it("asks nothing for no ids", async () => {
    const database = fake({ data: [] });
    expect(await fetchLikeSummary(database.client, [])).toEqual({ ok: true, summaries: [] });
    expect(database.asked).toEqual([]);
  });

  it(`refuses more than ${PHOTO_PAGE_MAX} ids before asking, as the database would`, async () => {
    const database = fake({ data: [] });
    const many = Array.from({ length: PHOTO_PAGE_MAX + 1 }, () => a);
    expect(await fetchLikeSummary(database.client, many)).toEqual({ ok: false, reason: "too_many" });
    expect(database.asked).toEqual([]);
  });

  it("has failed when the database reports an error, answers with something odd, or the call throws", async () => {
    for (const answer of [...failures, { data: null }, { data: "odd" }]) {
      expect(await fetchLikeSummary(fake(answer).client, [a])).toEqual({ ok: false, reason: "failed" });
    }
  });
});

describe("likePhoto", () => {
  it("sends only the photograph's id, and asks the database to ignore a like that is already there", async () => {
    const database = fake({});
    expect(await likePhoto(database.client, a)).toEqual({ ok: true });
    expect(database.asked).toEqual([
      ["from", "photo_likes"],
      ["upsert", { photo_id: a }, { onConflict: "photo_id,profile_id", ignoreDuplicates: true }],
    ]);
  });

  it("has failed when the database refuses or the call throws", async () => {
    for (const answer of failures) expect(await likePhoto(fake(answer).client, a)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("unlikePhoto", () => {
  it("removes by the photograph's id only; the row rules keep it to the member's own like", async () => {
    const database = fake({});
    expect(await unlikePhoto(database.client, a)).toEqual({ ok: true });
    expect(database.asked).toEqual([["from", "photo_likes"], ["delete"], ["eq", "photo_id", a]]);
  });

  it("has failed when the database refuses or the call throws", async () => {
    for (const answer of failures) expect(await unlikePhoto(fake(answer).client, a)).toEqual({ ok: false, reason: "failed" });
  });
});
