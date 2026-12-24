import { describe, expect, it } from "vitest";
import { removePhoto, removePost } from "./remove-photo";
import type { CoreClient } from "./queries";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

function fake(answer: { data?: unknown; error?: unknown } | "throws") {
  const asked: { name: string; args: unknown }[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      asked.push({ name, args });
      if (answer === "throws") throw new Error("network");
      return { data: answer.data ?? null, error: answer.error ?? null };
    },
  };
  return { client: client as unknown as CoreClient, asked };
}

describe.each([
  ["removePhoto", removePhoto, { name: "remove_photo", args: { p_photo_id: id } }],
  ["removePost", removePost, { name: "remove_post", args: { p_post_id: id } }],
] as const)("%s", (_, remove, call) => {
  it("asks the database's one removal function for it, with only the id, and is done when it answers with an id", async () => {
    const database = fake({ data: id });
    expect(await remove(database.client, id)).toEqual({ ok: true });
    expect(database.asked).toEqual([call]);
  });

  it("is refused, not failed, when the database answers with nothing: not allowed, already removed, or none such", async () => {
    expect(await remove(fake({ data: null }).client, id)).toEqual({ ok: false, reason: "refused" });
  });

  it("is refused for an answer that is not an id, so an odd answer never counts as removed", async () => {
    for (const data of [true, 1, "", {}, []]) {
      expect(await remove(fake({ data }).client, id)).toEqual({ ok: false, reason: "refused" });
    }
  });

  it("has failed, never succeeded, when the database reports an error (even with data) or the call throws", async () => {
    for (const answer of [{ error: { message: "denied" } }, { data: id, error: { message: "denied" } }, "throws"] as const) {
      expect(await remove(fake(answer).client, id)).toEqual({ ok: false, reason: "failed" });
    }
  });
});
