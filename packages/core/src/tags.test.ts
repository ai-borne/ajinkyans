import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { SLOW_DOWN_CODE } from "./database-refusals";
import type { CoreClient } from "./queries";
import { removableTagsQueryOptions, removeTag } from "./tags";

const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const tagId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

function fake(answer: { data?: unknown; error?: unknown } | "throws") {
  const asked: unknown[] = [];
  const rpc = async (name: string, args: unknown) => {
    asked.push([name, args]);
    if (answer === "throws") throw new Error("network");
    return { data: answer.data ?? null, error: answer.error ?? null };
  };
  return { client: { rpc } as unknown as CoreClient, asked };
}

describe("removing a tag", () => {
  const ask = (answer: Parameters<typeof fake>[0]) => removeTag(fake(answer).client, { photoId, tagId });

  it("asks the database's one removal function, with the photograph and the tag, and is done when it answers with that tag", async () => {
    const database = fake({ data: tagId });
    expect(await removeTag(database.client, { photoId, tagId })).toEqual({ ok: true });
    expect(database.asked).toEqual([["remove_tag", { p_photo_id: photoId, p_tag_id: tagId }]]);
  });

  it("is refused when the database removed nothing, and for any answer that is not that tag", async () => {
    for (const data of [null, "", true, photoId, {}, []]) expect(await ask({ data })).toEqual({ ok: false, reason: "refused" });
  });

  it("tells a full hour from a failure, and a failure is never a success", async () => {
    expect(await ask({ error: { code: SLOW_DOWN_CODE } })).toEqual({ ok: false, reason: "tooMany" });
    expect(await ask({ data: tagId, error: { code: "42501" } })).toEqual({ ok: false, reason: "failed", code: "42501" });
    expect(await ask("throws")).toEqual({ ok: false, reason: "failed" });
  });
});

describe("which tags may be removed", () => {
  const read = (database: ReturnType<typeof fake>) => new QueryClient().fetchQuery({ ...removableTagsQueryOptions(database.client, photoId), retryDelay: 0 });

  it("asks for one photograph", async () => {
    const rows = [{ id: tagId, name: "Mira", own: true }];
    const database = fake({ data: rows });
    expect(await read(database)).toEqual(rows);
    expect(database.asked).toEqual([["removable_tags", { p_photo_id: photoId }]]);
  });

  it("fails when the database does, asks once more, and not again when it was told to slow down", async () => {
    const [broken, slow] = [fake({ error: { code: "XX000" } }), fake({ error: { code: SLOW_DOWN_CODE } })];
    await expect(read(broken)).rejects.toEqual({ code: "XX000" });
    await expect(read(slow)).rejects.toEqual({ code: SLOW_DOWN_CODE });
    expect([broken.asked.length, slow.asked.length]).toEqual([2, 1]);
  });
});
