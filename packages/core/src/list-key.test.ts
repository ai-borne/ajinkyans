import { expect, it } from "vitest";
import { listOf, photoFiltersKey } from "./queries";

const cursor = { createdAt: "2026-11-01T00:00:00.000Z", id: "7d3f5a52-0c2e-4f6e-9a55-000000000001" };

it("knows every page of one list for the same list, and no other list", () => {
  const list = listOf(photoFiltersKey({ batchYear: 1998 }));
  expect(listOf(photoFiltersKey({ batchYear: 1998, cursor }))).toBe(list);
  for (const other of [{}, { batchYear: 1997 }, { batchYear: 1998, decade: 1990 }, { batchYear: 1998, house: "tilak" as const }, { batchYear: 1998, schoolNumber: "1204" }, { batchYear: 1998, uploaderId: cursor.id }, { batchYear: 1998, postId: cursor.id }]) {
    expect(listOf(photoFiltersKey({ ...other, cursor })), JSON.stringify(other)).not.toBe(list);
  }
  expect(listOf(["my-photos", cursor.id])).not.toBe(list);
});
