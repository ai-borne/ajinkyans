import { describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "./constants";
import { countUnreadNotices, fetchNotices, NOTICE_PAGE_SIZE } from "./notices";
import type { CoreClient } from "./queries";

const user = "11111111-1111-4111-8111-111111111111";
const kinds = [NOTICE_KINDS.tag];

// A stand-in for supabase-js that records the chain of calls on one read, and answers with what it is given.
function fake(answer: { data?: unknown; count?: number | null; error?: unknown }) {
  const asked: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "is", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      asked.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) =>
    resolve({ data: answer.data ?? null, count: answer.count ?? null, error: answer.error ?? null });
  const client = {
    from: (table: string) => {
      asked.push(["from", table]);
      return builder;
    },
  };
  return { client: client as unknown as CoreClient, asked };
}

describe("NOTICE_KINDS", () => {
  it("names the tag, like and report notices the database writes", () => {
    expect(NOTICE_KINDS).toEqual({
      tag: "photo_tag",
      like: "photo_like",
      report: "photo_report",
      reportHold: "photo_report_hold",
    });
  });
});

describe("fetchNotices", () => {
  it("reads only the member's own notices of the kinds asked for, newest first, one page", async () => {
    const database = fake({ data: [{ id: "n1" }] });
    expect(await fetchNotices(database.client, user, kinds)).toEqual([{ id: "n1" }]);
    expect(database.asked).toEqual([
      ["from", "notifications"],
      ["select", "*"],
      ["eq", "user_id", user],
      ["in", "kind", kinds],
      ["order", "created_at", { ascending: false }],
      ["limit", NOTICE_PAGE_SIZE],
    ]);
  });

  it("throws the database's error, so the query shows it failed", async () => {
    const error = { message: "denied" };
    await expect(fetchNotices(fake({ error }).client, user, kinds)).rejects.toBe(error);
  });
});

describe("countUnreadNotices", () => {
  it("counts only the member's unread notices of the kinds asked for, without reading them", async () => {
    const database = fake({ count: 3 });
    expect(await countUnreadNotices(database.client, user, kinds)).toBe(3);
    expect(database.asked).toEqual([
      ["from", "notifications"],
      ["select", "id", { count: "exact", head: true }],
      ["eq", "user_id", user],
      ["in", "kind", kinds],
      ["is", "read_at", null],
    ]);
  });

  it("counts nothing when the database gives no count or an error", async () => {
    expect(await countUnreadNotices(fake({}).client, user, kinds)).toBe(0);
    expect(await countUnreadNotices(fake({ count: 4, error: { message: "denied" } }).client, user, kinds)).toBe(0);
  });
});
