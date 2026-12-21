import { describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "./constants";
import { fetchNotices, NOTICE_PAGE_SIZE } from "./notices";
import type { CoreClient } from "./queries";

const kinds = [NOTICE_KINDS.tag, NOTICE_KINDS.like];

// A stand-in for supabase-js that records every function call. Nothing else may be called: the bell is one call.
function fake(answer: { data?: unknown; error?: unknown }) {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
    },
    from: () => {
      throw new Error("the bell reads no table: its notices, names and links come from one call");
    },
  } as unknown as CoreClient;
  return { client, calls };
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
  it("asks notices_page for only the kinds given, one page, and makes no other call", async () => {
    const { client, calls } = fake({ data: [{ id: "n1" }] });
    expect(await fetchNotices(client, kinds)).toEqual([{ id: "n1" }]);
    expect(calls).toEqual([{ fn: "notices_page", args: { p_kinds: kinds, p_limit: NOTICE_PAGE_SIZE } }]);
  });

  it("sends a copy of the kinds, so the caller's list can never be changed by the call", async () => {
    const { client, calls } = fake({ data: [] });
    await fetchNotices(client, kinds);
    expect((calls[0]?.args as { p_kinds: unknown }).p_kinds).not.toBe(kinds);
  });

  it("gives an empty list for no answer", async () => {
    expect(await fetchNotices(fake({ data: null }).client, kinds)).toEqual([]);
  });

  it("throws the database's error, so the query shows it failed", async () => {
    const error = { message: "denied" };
    await expect(fetchNotices(fake({ error }).client, kinds)).rejects.toBe(error);
  });
});
