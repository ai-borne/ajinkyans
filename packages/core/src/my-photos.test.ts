import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE } from "./constants";
import { MY_PHOTO_COLUMNS, fetchMyPhotos, myPhotosKey, type MyPhotosOwner } from "./my-photos";
import type { CoreClient } from "./queries";

const owner: MyPhotosOwner = { id: "11111111-1111-4111-8111-111111111111", username: "Ravi Patil", schoolNumber: "1204" };
const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

const row = {
  id: photoId,
  uploader_id: owner.id,
  capture_year: 1998,
  capture_on: "1998-06-21",
  decade: 1990,
  batch_year: 2001,
  house: "nehru",
  occasion: "sports",
  occasion_note: null,
  created_at: "2026-12-18T10:00:00.123456+00:00",
  updated_at: "2026-12-18T10:05:00+00:00",
  width: 4000,
  height: 3000,
  moderation_status: "clear",
};

type Call = { method: string; args: unknown[] };

// A stand-in for supabase-js's query builder: it records every call, in order, and answers with what it is given.
function fake(answer: { data?: unknown; error?: unknown }) {
  const calls: Call[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "or", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: answer.data ?? null, error: answer.error ?? null });
  const client = {
    from: (table: string) => {
      calls.push({ method: "from", args: [table] });
      return builder;
    },
    rpc: () => {
      throw new Error("my photos must not call a database function");
    },
  };
  return { client: client as unknown as CoreClient, calls };
}

describe("fetchMyPhotos", () => {
  it("reads the photos table, only the member's own rows, newest posted first, one page at a time", async () => {
    const database = fake({ data: [row] });
    await fetchMyPhotos(database.client, owner, null);
    expect(database.calls).toEqual([
      { method: "from", args: ["photos"] },
      { method: "select", args: [MY_PHOTO_COLUMNS] },
      { method: "eq", args: ["uploader_id", owner.id] },
      { method: "is", args: ["deleted_at", null] },
      { method: "order", args: ["created_at", { ascending: false }] },
      { method: "order", args: ["id", { ascending: false }] },
      { method: "limit", args: [PHOTO_PAGE_SIZE] },
    ]);
  });

  it("selects only the columns the grid needs: no storage keys, no upload key, no remover", () => {
    const columns = MY_PHOTO_COLUMNS.split(",").map((column) => column.trim());
    expect(columns).toEqual([
      "id",
      "uploader_id",
      "capture_year",
      "capture_on",
      "decade",
      "batch_year",
      "house",
      "occasion",
      "occasion_note",
      "created_at",
      "updated_at",
      "width",
      "height",
      "moderation_status",
    ]);
    for (const secret of ["display_key", "master_key", "thumb_key", "upload_key", "deleted_by", "*"]) expect(columns).not.toContain(secret);
  });

  it("pages after the last card with the existing cursor: older posts, or the same moment with a smaller id", async () => {
    const database = fake({ data: [] });
    await fetchMyPhotos(database.client, owner, { captureOn: "1998-06-21", createdAt: row.created_at, id: photoId });
    const or = database.calls.find((call) => call.method === "or");
    expect(or?.args).toEqual([`created_at.lt."${row.created_at}",and(created_at.eq."${row.created_at}",id.lt.${photoId})`]);
    const methods = database.calls.map((call) => call.method);
    expect(methods.indexOf("or")).toBeLessThan(methods.indexOf("order"));
  });

  it("refuses a cursor that is not a timestamp and an id, so nothing odd reaches the filter", async () => {
    const bad = [
      { captureOn: null, createdAt: 'x",id.gt.0', id: photoId },
      { captureOn: null, createdAt: row.created_at, id: "1),or(true" },
      { captureOn: null, createdAt: "", id: photoId },
    ];
    for (const cursor of bad) {
      const database = fake({ data: [row] });
      await expect(fetchMyPhotos(database.client, owner, cursor)).rejects.toThrow();
      expect(database.calls.some((call) => call.method === "or")).toBe(false);
    }
  });

  it("turns each row into a card with the member's own name and number, and marks held ones", async () => {
    const held = { ...row, id: "8d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02", moderation_status: "pending", width: null, height: null };
    const cards = await fetchMyPhotos(fake({ data: [row, held] }).client, owner, null);
    expect(cards).toEqual([
      {
        id: photoId,
        uploader_id: owner.id,
        uploader_username: owner.username,
        uploader_school_number: owner.schoolNumber,
        capture_year: 1998,
        capture_on: "1998-06-21",
        decade: 1990,
        batch_year: 2001,
        house: "nehru",
        occasion: "sports",
        occasion_note: null,
        created_at: row.created_at,
        tagged_usernames: [],
        updated_at: row.updated_at,
        width: 4000,
        height: 3000,
        held: false,
      },
      expect.objectContaining({ id: held.id, held: true, width: null, height: null }),
    ]);
  });

  it("drops any row that is not the member's own, even if the database were ever to send one", async () => {
    const other = { ...row, id: "9d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e03", uploader_id: "22222222-2222-4222-8222-222222222222" };
    const cards = await fetchMyPhotos(fake({ data: [row, other] }).client, owner, null);
    expect(cards.map((card) => card.id)).toEqual([photoId]);
  });

  it("throws when the database reports an error, and gives nothing for no rows", async () => {
    await expect(fetchMyPhotos(fake({ error: { message: "denied" } }).client, owner, null)).rejects.toBeTruthy();
    expect(await fetchMyPhotos(fake({ data: null }).client, owner, null)).toEqual([]);
  });
});

describe("myPhotosKey", () => {
  it("is the member's own key for each page, apart from the archive's", () => {
    expect(myPhotosKey(owner.id, null)).toEqual(["my-photos", owner.id, null, null]);
    expect(myPhotosKey(owner.id, { captureOn: null, createdAt: row.created_at, id: photoId })).toEqual(["my-photos", owner.id, row.created_at, photoId]);
  });
});
