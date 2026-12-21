import { describe, expect, it } from "vitest";
import { fetchDeletionPreview, isLastAdminRefusal, parseDeletionPreview } from "./account-deletion";
import { DB_ERROR_CODES } from "./constants";
import { fakeCoreClient, plainFailures } from "./fake-core-client";

// What the "Delete my account" sheet (Phase 15) is told before the member confirms: how many of their own photographs,
// likes and live share links will go, and whether they are the last admin (who cannot leave).
const row = (photographs: unknown, likes: unknown, links: unknown, last_admin: unknown) => [{ photographs, likes, links, last_admin }];

describe("parseDeletionPreview", () => {
  it("gives back exactly what the database counted, named for the screen", () => {
    expect(parseDeletionPreview(row(3, 12, 2, false))).toEqual({ photographs: 3, likes: 12, links: 2, lastAdmin: false });
    expect(parseDeletionPreview(row(0, 0, 0, true))).toEqual({ photographs: 0, likes: 0, links: 0, lastAdmin: true });
  });

  it("gives a value nobody can change afterwards", () => {
    const preview = parseDeletionPreview(row(1, 1, 1, false));
    expect(Object.isFrozen(preview)).toBe(true);
  });

  it("gives null for a count that is not a whole number of zero or more", () => {
    for (const odd of [-1, 1.5, Number.NaN, "3", null, undefined, true, {}]) {
      expect(parseDeletionPreview(row(odd, 0, 0, false))).toBeNull();
      expect(parseDeletionPreview(row(0, odd, 0, false))).toBeNull();
      expect(parseDeletionPreview(row(0, 0, odd, false))).toBeNull();
    }
  });

  it("gives null when last_admin is not a true or false", () => {
    for (const odd of [0, 1, "false", null, undefined]) expect(parseDeletionPreview(row(0, 0, 0, odd))).toBeNull();
  });

  it("gives null unless there is exactly one row with exactly the four fields", () => {
    for (const odd of [[], [...row(1, 1, 1, false), ...row(1, 1, 1, false)], row(1, 1, 1, false)[0], null, "1,1,1"]) {
      expect(parseDeletionPreview(odd)).toBeNull();
    }
    expect(parseDeletionPreview([{ photographs: 1, likes: 1, links: 1 }])).toBeNull();
    expect(parseDeletionPreview([{ photographs: 1, likes: 1, links: 1, last_admin: false, email: "x" }])).toBeNull();
  });
});

describe("fetchDeletionPreview", () => {
  it("asks account_deletion_preview with nothing, so it can only ever be about the signed-in member", async () => {
    const { client, asked } = fakeCoreClient({ data: row(3, 1, 2, false) });
    expect(await fetchDeletionPreview(client)).toEqual({ photographs: 3, likes: 1, links: 2, lastAdmin: false });
    expect(asked).toEqual([["rpc", "account_deletion_preview", undefined]]);
  });

  it("gives null when the database refuses, answers oddly, or the call itself fails", async () => {
    for (const answer of [...plainFailures, { data: row(-1, 0, 0, false) }, { data: [] }]) {
      expect(await fetchDeletionPreview(fakeCoreClient(answer).client)).toBeNull();
    }
  });
});

describe("isLastAdminRefusal", () => {
  it("recognises the database refusing to delete the last admin, and nothing else", () => {
    expect(isLastAdminRefusal({ code: DB_ERROR_CODES.lastAdmin })).toBe(true);
    for (const other of [{ code: DB_ERROR_CODES.tooMany }, { code: "42501" }, { message: "last admin" }, null, undefined, "P4030"]) {
      expect(isLastAdminRefusal(other)).toBe(false);
    }
  });
});
