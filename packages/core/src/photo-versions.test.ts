import { describe, expect, it } from "vitest";
import { withPhotoVersions } from "./index";
import { fetchPhotos, heldPhotosQueryOptions, type CoreClient } from "./queries";

const a = "00000000-0000-4000-8000-0000000000a1";
const b = "00000000-0000-4000-8000-0000000000a2";
const c = "00000000-0000-4000-8000-0000000000a3";
const stamp = "2026-12-18T10:00:00.123456+00:00";
const later = "2026-12-19T08:30:00.000001+00:00";

type VersionRow = { id: string; updated_at: string };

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
  it("asks the photographs table for the id and updated_at of exactly the cards it has, and nothing else", async () => {
    const { client, asked } = fakeClient({ rows: [] });
    await withPhotoVersions(client, [{ id: a }, { id: b }]);
    expect(asked).toEqual([{ table: "photos", columns: "id, updated_at", column: "id", ids: [a, b] }]);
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
      { id: a, capture_year: 1998, updated_at: stamp },
      { id: b, capture_year: 2001, updated_at: later },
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

  it("ignores a time the database sent back that is not text", async () => {
    const { client } = fakeClient({ rows: [{ id: a, updated_at: 5 as unknown as string }] });
    expect((await withPhotoVersions(client, [{ id: a }]))[0]?.updated_at).toBeNull();
  });
});

describe("where the versions are added", () => {
  it("to every page of the archive", async () => {
    const { client } = fakeClient({ cards: [{ id: a }, { id: b }], rows: [{ id: a, updated_at: stamp }] });
    const photos = await fetchPhotos(client, {});
    expect(photos.map((photo) => [photo.id, photo.updated_at])).toEqual([
      [a, stamp],
      [b, null],
    ]);
  });

  it("to the photographs held for review", async () => {
    const { client } = fakeClient({ cards: [{ id: c }], rows: [{ id: c, updated_at: later }] });
    const options = heldPhotosQueryOptions(client);
    const held = await (options.queryFn as unknown as () => Promise<{ id: string; updated_at: string | null }[]>)();
    expect(held).toEqual([{ id: c, updated_at: later }]);
  });
});
