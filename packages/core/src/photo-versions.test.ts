import { describe, expect, it } from "vitest";
import { factsFromRow } from "./photo-versions";
import { heldPhotosQueryOptions, type CoreClient } from "./queries";

const stamp = "2026-12-18T10:00:00.123456+00:00";
const row = { updated_at: stamp, width: 4000, height: 3000, moderation_status: "clear" };

describe("what a photograph's row says about its files", () => {
  it("is when they last changed, exactly as the database wrote it, the size, and whether it is held", () => {
    expect(factsFromRow(row)).toEqual({ updated_at: stamp, width: 4000, height: 3000, held: false });
  });

  it("knows no size unless both numbers are whole and more than nothing, and keeps the version all the same", () => {
    for (const [width, height] of [[null, null], [4000, null], [null, 3000], [0, 3000], [-1, 3000], [40.5, 3000], ["4000", "3000"], [Number.NaN, 3000]]) {
      expect(factsFromRow({ ...row, width, height })).toMatchObject({ updated_at: stamp, width: null, height: null });
    }
  });

  it("knows no version when the time is not text", () => {
    expect(factsFromRow({ ...row, updated_at: 5 }).updated_at).toBeNull();
    expect(factsFromRow({}).updated_at).toBeNull();
  });

  it("is held while it is not clear, and neither held nor clear when the status could not be read", () => {
    for (const status of ["pending", "quarantined", "rejected"]) expect(factsFromRow({ ...row, moderation_status: status }).held).toBe(true);
    expect(factsFromRow({ ...row, moderation_status: undefined }).held).toBeNull();
  });
});

describe("the review list", () => {
  it("reads each photograph's facts in the one call that lists it", async () => {
    const asked: string[] = [];
    const held = { id: "c", updated_at: stamp, width: 5, height: 6, moderation_status: "quarantined" };
    const client = { rpc: async (name: string) => (asked.push(name), { data: [held], error: null }) } as unknown as CoreClient;
    const read = heldPhotosQueryOptions(client).queryFn as unknown as () => Promise<unknown>;
    expect(await read()).toEqual([{ ...held, held: true }]);
    expect(asked).toEqual(["held_photos"]);
  });
});
