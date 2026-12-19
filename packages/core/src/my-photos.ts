import { PHOTO_PAGE_SIZE } from "./constants";
import type { PhotoCard } from "./database";
import type { PhotoCursor } from "./photograph-order";
import { factsFromRow, type WithVersion } from "./photo-versions";
import type { CoreClient } from "./queries";

// The member whose photographs Me lists. Their name and number go on each card, since the cards are their own.
export type MyPhotosOwner = { id: string; username: string; schoolNumber: string };

// Only what a grid tile and the viewer need. No storage key, upload key or remover is ever read.
export const MY_PHOTO_COLUMNS =
  "id, uploader_id, capture_year, capture_on, decade, batch_year, house, occasion, occasion_note, created_at, updated_at, width, height, moderation_status";

// A cursor is built from a row this list already read, so it is a timestamp and an id. It is checked anyway, because
// it is written into the filter text, and anything else is refused before a request is made.
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function afterCursor(cursor: PhotoCursor): string {
  if (!TIMESTAMP.test(cursor.createdAt) || !UUID.test(cursor.id)) throw new Error("my-photos: cursor is not a timestamp and an id");
  return `created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`;
}

// Every page of one member's list starts with this, so a refresh after an upload can drop them all at once.
export function myPhotosOwnerKey(ownerId: string) {
  return ["my-photos", ownerId] as const;
}

export function myPhotosKey(ownerId: string, cursor: PhotoCursor | null) {
  return [...myPhotosOwnerKey(ownerId), cursor?.createdAt ?? null, cursor?.id ?? null] as const;
}

type MyPhotoRow = {
  id: string;
  uploader_id: string;
  capture_year: number | null;
  capture_on: string | null;
  decade: number | null;
  batch_year: number | null;
  house: PhotoCard["house"];
  occasion: PhotoCard["occasion"];
  occasion_note: string | null;
  created_at: string;
  updated_at: unknown;
  width: unknown;
  height: unknown;
  moderation_status: unknown;
};

// The names tagged on each photograph, in name order, as the archive's search gives them: its tags, then the tagged
// members' names, both read through the member's own session. If either read fails the cards keep no names; a
// photograph is never hidden because its tags could not be read.
async function taggedNames(client: CoreClient, photoIds: string[]): Promise<Map<string, string[]>> {
  try {
    const { data: tags, error } = await client.from("photo_tags").select("photo_id, school_number").in("photo_id", photoIds);
    if (error || !tags || tags.length === 0) return new Map();
    const numbers = [...new Set(tags.map((tag) => tag.school_number))];
    const { data: people, error: peopleError } = await client.from("profiles").select("school_number, username").in("school_number", numbers);
    if (peopleError || !people) return new Map();
    const nameOf = new Map(people.map((person) => [person.school_number, person.username] as const));
    const names = new Map<string, string[]>();
    for (const tag of tags) {
      const name = nameOf.get(tag.school_number);
      if (name !== undefined) names.set(tag.photo_id, [...(names.get(tag.photo_id) ?? []), name]);
    }
    for (const list of names.values()) list.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return names;
  } catch {
    return new Map();
  }
}

function toCard(row: MyPhotoRow, owner: MyPhotosOwner, tagged: string[]): WithVersion<PhotoCard> {
  return {
    id: row.id,
    uploader_id: row.uploader_id,
    uploader_username: owner.username,
    uploader_school_number: owner.schoolNumber,
    capture_year: row.capture_year,
    capture_on: row.capture_on,
    decade: row.decade,
    batch_year: row.batch_year,
    house: row.house,
    occasion: row.occasion,
    occasion_note: row.occasion_note,
    created_at: row.created_at,
    tagged_usernames: tagged,
    ...factsFromRow(row),
  };
}

/**
 * One page of the member's own photographs, newest posted first, held ones included. It reads the photos table through
 * the member's own session, so the database's row rules decide what comes back (they already let an uploader see their
 * own held photographs, and hide removed ones). A row that is somehow not theirs is dropped all the same.
 */
export async function fetchMyPhotos(client: CoreClient, owner: MyPhotosOwner, cursor: PhotoCursor | null) {
  const filter = cursor ? afterCursor(cursor) : null;
  let query = client.from("photos").select(MY_PHOTO_COLUMNS).eq("uploader_id", owner.id).is("deleted_at", null);
  if (filter) query = query.or(filter);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PHOTO_PAGE_SIZE);
  if (error) throw error;
  const rows = ((data ?? []) as MyPhotoRow[]).filter((row) => row.uploader_id === owner.id);
  if (rows.length === 0) return [];
  const names = await taggedNames(client, rows.map((row) => row.id));
  return rows.map((row) => toCard(row, owner, names.get(row.id) ?? []));
}
