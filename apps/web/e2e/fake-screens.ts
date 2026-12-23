import { NOTICE_KINDS, type Database, type SharedPhotoCard } from "@ajinkyans/core";
import { ACCOUNTS } from "./fake-accounts.ts";
import { FEED_PHOTOS, MEMBER, uuid } from "./fake-data.ts";

// What the screens beyond the four tabs read: the notices page, the directory, the admins' Review and a family link's view.

type Functions = Database["public"]["Functions"];

/** The hash a family visitor's cookie holds. Made up: it opens nothing but the fake backend. */
export const FAMILY_HASH = "a".repeat(64);

export const NOTICES: Functions["notices_page"]["Returns"] = [
  {
    id: uuid(3, 1),
    user_id: MEMBER.id,
    kind: NOTICE_KINDS.tag,
    photo_id: FEED_PHOTOS[1]!.id,
    school_number: MEMBER.school_number,
    actor_id: null,
    read_at: null,
    email_status: null,
    created_at: MEMBER.created_at,
    actor_username: null,
    photo_openable: true,
  },
];

export const PENDING = ACCOUNTS.flatMap(({ profile }) => (profile?.status === "pending" ? [profile] : []));

export const HELD: Functions["held_photos"]["Returns"] = FEED_PHOTOS.filter((row) => row.moderation_status !== "clear");
export const REPORTS = [{ photo_id: FEED_PHOTOS[1]!.id, reason: "other", note: "A made-up note" }] as const;

export const FAMILY_HEADER: Functions["share_link_header"]["Returns"] = [
  { sharer_username: MEMBER.username, sharer_passout_year: MEMBER.passout_year, kind: "batch", batch_year: MEMBER.passout_year },
];
export const FAMILY_PHOTOS: readonly SharedPhotoCard[] = FEED_PHOTOS.filter((row) => row.moderation_status === "clear")
  .slice(0, 6)
  .map((row) => ({
    id: row.id,
    uploader_username: row.uploader_username,
    capture_year: row.capture_year,
    capture_on: row.capture_on,
    decade: row.decade,
    batch_year: row.batch_year,
    house: row.house,
    occasion: row.occasion,
    occasion_note: row.occasion_note,
    created_at: row.created_at,
    tagged_usernames: row.tagged_usernames,
  }));
