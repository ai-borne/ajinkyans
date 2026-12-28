import { OCCASIONS, type Database, type Profile } from "@ajinkyans/core";

// The made-up members and photographs the member browser tests look at. Nobody here is real.

type Functions = Database["public"]["Functions"];
export type FeedRow = Functions["feed_photos"]["Returns"][number];

export const uuid = (kind: number, number: number) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(number).padStart(12, "0")}`;
const FIRST_DAY = Date.UTC(2026, 0, 1);
const HOUR_MS = 60 * 60 * 1000;

export const MEMBER_EMAIL = "member@example.org";
export const UNREAD = 3;
// The fewest alumni whose number the home page shows, so its first view is tested with that line there.
export const JOINED: Functions["public_counts"]["Returns"][number] = { alumni: 100, batches: 23 };

export const MEMBER: Profile = {
  id: uuid(1, 1),
  username: "Made Up Member",
  school_number: "1204",
  joining_year: 1991,
  passout_year: 1998,
  junior_house: "nehru",
  senior_house: "tilak",
  girls_hostel: false,
  city: "Satara",
  profession: "Engineer",
  status: "vouched",
  role: "alumnus",
  created_at: new Date(FIRST_DAY).toISOString(),
  updated_at: new Date(FIRST_DAY).toISOString(),
};

const BATCHMATE = { id: uuid(1, 2), username: "Made Up Batchmate", school_number: "1188" };
const OLDER_BATCH = 1975;
/** A batch nobody has added a photograph from. */
export const EMPTY_BATCH = 1980;

// What a member might type to break out of the data a page carries.
export const NOTE_WITH_A_SCRIPT = "</script><script>window.slippedIn = true</script><!--";

// More than one page of the Feed (24), so a test can load the second.
const PHOTO_COUNT = 30;
// A wide picture, an upright one and a panorama, and one saved before sizes were kept.
const SIZES = [
  { width: 4032, height: 3024 },
  { width: 1800, height: 2400 },
  { width: 4096, height: 1400 },
  { width: null, height: null },
] as const;

function photo(index: number): FeedRow {
  const own = index % 3 === 0;
  const uploader = own ? MEMBER : BATCHMATE;
  const posted = new Date(FIRST_DAY - index * HOUR_MS).toISOString();
  const batch = index % 2 === 0 ? MEMBER.passout_year : OLDER_BATCH;
  return {
    id: uuid(2, index + 1),
    uploader_id: uploader.id,
    uploader_username: uploader.username,
    uploader_school_number: uploader.school_number,
    capture_year: batch,
    capture_on: null,
    decade: Math.floor(batch / 10) * 10,
    batch_year: batch,
    house: null,
    occasion: OCCASIONS[index % OCCASIONS.length]!.value,
    occasion_note: index === 1 ? NOTE_WITH_A_SCRIPT : null,
    created_at: posted,
    tagged_usernames: own ? [BATCHMATE.username] : [],
    updated_at: posted,
    ...SIZES[index % SIZES.length]!,
    // The member's newest photograph is still waiting for review, which only they and the admins can see.
    moderation_status: index === 0 ? "quarantined" : "clear",
    like_count: index,
    liked_by_me: index % 4 === 1,
  };
}

/** The first photograph of every post the member may see, newest first, as feed_photos returns them. e2e/fake-posts.ts makes the posts. */
export const FEED_PHOTOS: readonly FeedRow[] = Array.from({ length: PHOTO_COUNT }, (_, index) => photo(index));
/** How many of them are of the member's own batch. */
export const BATCH_COUNT = FEED_PHOTOS.filter((row) => row.batch_year === MEMBER.passout_year).length;

export const BLOCKED: Functions["blocked_members"]["Returns"] = [
  { member_id: uuid(1, 3), blocked_at: new Date(FIRST_DAY).toISOString(), username: "Made Up Stranger" },
];

/** What deleting the member's account would take with it. */
export const DELETION: Functions["account_deletion_preview"]["Returns"][number] = {
  photographs: FEED_PHOTOS.filter((row) => row.uploader_id === MEMBER.id).length,
  likes: 2,
  links: 0,
  last_admin: false,
};
