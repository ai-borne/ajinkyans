import { describe, expect, it } from "vitest";
import { fetchNoticeLinks } from "./notice-links";
import type { CoreClient } from "./queries";

const liker = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const kept = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const removed = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

type Answer = { data?: unknown; error?: unknown } | "throws";

// A stand-in for supabase-js: each table answers with what it is given, and every call is recorded in order.
function fake(answers: Record<string, Answer>) {
  const asked: unknown[][] = [];
  const client = {
    from: (table: string) => {
      asked.push(["from", table]);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "in"]) {
        builder[method] = (...args: unknown[]) => {
          asked.push([method, ...args]);
          return builder;
        };
      }
      builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        const answer = answers[table] ?? {};
        if (answer === "throws") return Promise.reject(new Error("network")).then(resolve, reject);
        return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null }).then(resolve, reject);
      };
      return builder;
    },
  };
  return { client: client as unknown as CoreClient, asked };
}

const rows = [
  { actor_id: liker, photo_id: kept },
  { actor_id: liker, photo_id: removed },
  { actor_id: null, photo_id: null },
  { actor_id: other, photo_id: kept },
];

describe("fetchNoticeLinks", () => {
  it("reads the named members and the photographs the member can still open, each once, through the member's session", async () => {
    const database = fake({
      profiles: { data: [{ id: liker, username: "Meera" }, { id: other, username: "Vikram" }] },
      photos: { data: [{ id: kept }] },
    });
    const links = await fetchNoticeLinks(database.client, rows);
    expect(links.names).toEqual(new Map([[liker, "Meera"], [other, "Vikram"]]));
    expect(links.openable).toEqual(new Set([kept]));
    expect(database.asked).toEqual([
      ["from", "profiles"],
      ["select", "id, username"],
      ["in", "id", [liker, other]],
      ["from", "photos"],
      ["select", "id"],
      ["in", "id", [kept, removed]],
    ]);
  });

  it("asks nothing when no notice names a member or a photograph", async () => {
    const database = fake({});
    const links = await fetchNoticeLinks(database.client, [{ actor_id: null, photo_id: null }]);
    expect(links).toEqual({ names: new Map(), openable: new Set() });
    expect(database.asked).toEqual([]);
  });

  it("knows no names when the names cannot be read, and still knows which photographs open", async () => {
    for (const failure of [{ error: { message: "denied" } }, "throws"] as const) {
      const links = await fetchNoticeLinks(fake({ profiles: failure, photos: { data: [{ id: kept }] } }).client, rows);
      expect(links.names).toEqual(new Map());
      expect(links.openable).toEqual(new Set([kept]));
    }
  });

  it("says it does not know which photographs open when that cannot be read, rather than hiding every link", async () => {
    for (const failure of [{ error: { message: "denied" } }, "throws"] as const) {
      const links = await fetchNoticeLinks(fake({ profiles: { data: [] }, photos: failure }).client, rows);
      expect(links.openable).toBeNull();
    }
  });
});
