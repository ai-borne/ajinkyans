import type { ModerationStatus, NotificationRow, Occasion, PhotoCard, PhotoHouse, Profile } from "./database";

// What the one-call-per-screen functions answer (supabase/migrations/20261222120000_one_call_per_screen.sql, and
// 20261224120000_posts.sql for the two that give posts). Each is a row exactly as the database returns it; the modules next to the screens turn them into what a screen holds.

// feed_photos: a photograph card with everything it needs, so no second call is made for its files, size or likes.
export type FeedRow = Omit<PhotoCard, "updated_at" | "width" | "height" | "held" | "like_count" | "liked_by_me" | "link"> & {
  updated_at: string;
  width: number | null;
  height: number | null;
  moderation_status: ModerationStatus;
  like_count: number;
  liked_by_me: boolean;
  // Two columns no screen uses. The school number in particular goes no further than the server (feed-card.ts).
  uploader_school_number: string;
  decade: number | null;
};

// feed_posts: one post, with its first photographs, or all of them when it was asked for by itself. No school number.
export type PostPhotoRow = Pick<FeedRow, "id" | "capture_year" | "capture_on" | "updated_at" | "width" | "height" | "moderation_status" | "tagged_usernames" | "like_count" | "liked_by_me">;
type PostFactsRow = {
  id: string;
  caption: string | null;
  batch_year: number | null;
  house: PhotoHouse | null;
  occasion: Occasion | null;
  created_at: string;
  // How many of its photographs whoever asked may see.
  photo_count: number;
};
export type PostRow = PostFactsRow & {
  uploader_id: string;
  uploader_username: string;
  held: boolean;
  tagged_usernames: string[];
  photos: PostPhotoRow[];
};
// shared_posts: the same for a batch family link. Nothing in it names or numbers any member.
export type SharedPostRow = PostFactsRow & {
  photos: Pick<PostPhotoRow, "id" | "capture_year" | "capture_on" | "updated_at" | "width" | "height">[];
};

// notices_page: a notice with its actor's name and whether its photograph can still be opened (null: it has none).
export type NoticeRow = NotificationRow & { actor_username: string | null; photo_openable: boolean | null };

// blocked_members: one block of the signed-in member's own, with the blocked member's name when it can be read.
export type BlockedRow = { member_id: string; blocked_at: string; username: string | null };

// viewer_context: the member's own profile (null until they make one), the vouching flag, and the unread notice count.
export type ViewerContextRow = { profile: Profile | null; vouching: boolean; unread: number };
