import { describe, expect, it } from "vitest";
import { withPhotoVersions } from "./index";
import { fetchPhotos, heldPhotosQueryOptions, type CoreClient } from "./queries";

const a = "00000000-0000-4000-8000-0000000000a1";
const b = "00000000-0000-4000-8000-0000000000a2";
const c = "00000000-0000-4000-8000-0000000000a3";
const stamp = "2026-12-18T10:00:00.123456+00:00";
const later = "2026-12-19T08:30:00.000001+00:00";

type VersionRow = {
  id: string;
  updated_at: string;
  width?: number | null;
  height?: number | null;
  moderation_status?: string;
};

// A stand-in for the one read the merge makes. It remembers what was asked.
function fakeClient(options: { rows?: VersionRow[]; error?: boolean; reject?: boolean; cards?: { id: string }[] } = {}) {
  const asked: { table: string; columns: string; column: string; ids: string[] }[] = [];
  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          return {
            in(column: string, ids: string[]) {
              asked.push({ table, columns, column, ids });
              if (options.reject) return Promise.reject(new Error("network"));
              return Promise.resolve(
                options.error ? { data: null, error: { message: "denied" } } : { data: options.rows ?? [], error: null },
              );
            },
          };
        },
      };
    },
    rpc: async () => ({ data: options.cards ?? [], error: null }),
  };
  return { client: client as unknown as CoreClient, asked };
}

describe("giving photograph cards the version of their files", () => {
  it("asks the photographs table for the id, updated_at, width, height and moderation status of exactly the cards it has, and nothing else", async () => {
    const { client, asked } = fakeClient({ rows: [] });
    await withPhotoVersions(client, [{ id: a }, { id: b }]);
    expect(asked).toEqual([{ table: "photos", columns: "id, updated_at, width, height, moderation_status", column: "id", ids: [a, b] }]);
  });

  it("puts each card's own updated_at on it and leaves everything else as it was", async () => {
    const { client } = fakeClient({
      rows: [
        { id: b, updated_at: later },
        { id: a, updated_at: stamp },
      ],
    });
    const cards = [
      { id: a, capture_year: 1998 },
      { id: b, capture_year: 2001 },
    ];
    const merged = await withPhotoVersions(client, cards);
    expect(merged).toEqual([
      { id: a, capture_year: 1998, updated_at: stamp, width: null, height: null, held: null },
      { id: b, capture_year: 2001, updated_at: later, width: null, height: null, held: null },
    ]);
    expect(cards[0]).not.toHaveProperty("updated_at");
  });

  it("gives a card no version when the database shows nothing for it", async () => {
    const { client } = fakeClient({ rows: [{ id: a, updated_at: stamp }] });
    const merged = await withPhotoVersions(client, [{ id: a }, { id: c }]);
    expect(merged.map((card) => card.updated_at)).toEqual([stamp, null]);
  });

  it("asks nothing when there are no cards", async () => {
    const { client, asked } = fakeClient();
    expect(await withPhotoVersions(client, [])).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("asks once for a photograph that appears twice", async () => {
    const { client, asked } = fakeClient({ rows: [{ id: a, updated_at: stamp }] });
    await withPhotoVersions(client, [{ id: a }, { id: a }]);
    expect(asked[0]?.ids).toEqual([a]);
  });

  it("still shows every photograph, unversioned, when the read fails, because an unversioned address works", async () => {
    for (const failure of [{ error: true }, { reject: true }]) {
      const { client } = fakeClient(failure);
      const merged = await withPhotoVersions(client, [{ id: a }, { id: b }]);
      expect(merged.map((card) => card.id)).toEqual([a, b]);
      expect(merged.map((card) => card.updated_at)).toEqual([null, null]);
    }
  });

  it("gives each card the size of its master, so a gallery can reserve the right shape", async () => {
    const { client } = fakeClient({
      rows: [
        { id: a, updated_at: stamp, width: 4000, height: 3000 },
        { id: b, updated_at: later, width: 1200, height: 3600 },
      ],
    });
    const merged = await withPhotoVersions(client, [{ id: a }, { id: b }, { id: c }]);
    expect(merged.map((card) => [card.width, card.height])).toEqual([
      [4000, 3000],
      [1200, 3600],
      [null, null],
    ]);
  });

  it("gives no size when the saved size is not a pair of whole positive numbers", async () => {
    const bad: [unknown, unknown][] = [
      [null, 300],
      [300, null],
      [0, 300],
      [-5, 300],
      [1.5, 300],
      ["300", "200"],
      [Number.NaN, 300],
    ];
    for (const [width, height] of bad) {
      const { client } = fakeClient({ rows: [{ id: a, updated_at: stamp, width, height } as unknown as VersionRow] });
      const [card] = await withPhotoVersions(client, [{ id: a }]);
      expect([card?.width, card?.height]).toEqual([null, null]);
      expect(card?.updated_at).toBe(stamp);
    }
  });

  it("keeps a card's version when only the size is missing", async () => {
    const { client } = fakeClient({ rows: [{ id: a, updated_at: stamp }] });
    const [card] = await withPhotoVersions(client, [{ id: a }]);
    expect(card).toMatchObject({ updated_at: stamp, width: null, height: null });
  });

  it("ignores a time the database sent back that is not text", async () => {
    const { client } = fakeClient({ rows: [{ id: a, updated_at: 5 as unknown as string }] });
    expect((await withPhotoVersions(client, [{ id: a }]))[0]?.updated_at).toBeNull();
  });
});

describe("marking the cards that are held", () => {
  it("marks a card held while its photograph is not clear, and not held once it is", async () => {
    const { client } = fakeClient({
      rows: [
        { id: a, updated_at: stamp, moderation_status: "clear" },
        { id: b, updated_at: stamp, moderation_status: "quarantined" },
        { id: c, updated_at: stamp, moderation_status: "pending" },
      ],
    });
    const merged = await withPhotoVersions(client, [{ id: a }, { id: b }, { id: c }]);
    expect(merged.map((card) => card.held)).toEqual([false, true, true]);
  });

  it("does not say a card is held, or clear, when its status could not be read", async () => {
    const missing = fakeClient({ rows: [{ id: a, updated_at: stamp }] });
    expect((await withPhotoVersions(missing.client, [{ id: a }, { id: b }])).map((card) => card.held)).toEqual([null, null]);
    for (const failure of [{ error: true }, { reject: true }]) {
      const { client } = fakeClient(failure);
      expect((await withPhotoVersions(client, [{ id: a }]))[0]?.held).toBeNull();
    }
  });
});

describe("where the versions come from", () => {
  const feedRow = (id: string, updated: string) => ({ id, updated_at: updated, width: 10, height: 20, moderation_status: "clear", like_count: 0, liked_by_me: false });

  it("the archive's own call, so a page of the archive reads no table after it", async () => {
    const { client, asked } = fakeClient({ cards: [feedRow(a, stamp), feedRow(b, later)] as never });
    const photos = await fetchPhotos(client, {});
    expect(photos.map((photo) => [photo.id, photo.updated_at])).toEqual([
      [a, stamp],
      [b, later],
    ]);
    expect(asked).toEqual([]);
  });

  it("the review list's own call too", async () => {
    const { client, asked } = fakeClient({ cards: [{ id: c, updated_at: later, width: 5, height: 6, moderation_status: "quarantined" }] as never });
    const options = heldPhotosQueryOptions(client);
    const held = await (options.queryFn as unknown as () => Promise<{ id: string }[]>)();
    expect(held).toEqual([{ id: c, updated_at: later, width: 5, height: 6, moderation_status: "quarantined", held: true }]);
    expect(asked).toEqual([]);
  });
});
