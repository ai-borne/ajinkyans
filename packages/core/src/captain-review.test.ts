import { describe, expect, it } from "vitest";
import { fetchCaptainReview } from "./captain-review";
import type { CoreClient } from "./queries";

function fake(answer: { data?: unknown; error?: unknown } | "throws") {
  const asked: string[] = [];
  const client = {
    rpc: async (name: string) => {
      asked.push(name);
      if (answer === "throws") throw new Error("network");
      return { data: answer.data ?? null, error: answer.error ?? null };
    },
  };
  return { client: client as unknown as CoreClient, asked };
}

describe("fetchCaptainReview", () => {
  it("asks the database's one captain review function, and is on only for a true answer", async () => {
    const on = fake({ data: true });
    expect(await fetchCaptainReview(on.client)).toBe(true);
    expect(on.asked).toEqual(["captain_review_enabled"]);
    expect(await fetchCaptainReview(fake({ data: false }).client)).toBe(false);
  });

  it("is off, never on, when the answer is missing, odd, an error, or the call fails", async () => {
    for (const answer of [{ data: null }, { data: "true" }, { data: 1 }, { data: true, error: { message: "denied" } }, "throws"] as const) {
      expect(await fetchCaptainReview(fake(answer).client)).toBe(false);
    }
  });
});
