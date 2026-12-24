import type { ModerationStatus, NotificationRow, PhotoCard, Profile } from "./database";

// What the one-call-per-screen functions answer (supabase/migrations/20261222120000_one_call_per_screen.sql). Each is a
// row exactly as the database returns it; the modules next to the screens turn them into what a screen holds.

// feed_photos: a photograph card with everything it needs, so no second call is made for its files, size or likes.
export type FeedRow = Omit<PhotoCard, "updated_at" | "width" | "height" | "held" | "like_count" | "liked_by_me" | "link"> & {
  updated_at: string;
  width: number | null;
  height: number | null;
  moderation_status: ModerationStatus;
  like_count: number;
  liked_by_me: boolean;
};

// notices_page: a notice with its actor's name and whether its photograph can still be opened (null: it has none).
export type NoticeRow = NotificationRow & { actor_username: string | null; photo_openable: boolean | null };

// blocked_members: one block of the signed-in member's own, with the blocked member's name when it can be read.
export type BlockedRow = { member_id: string; blocked_at: string; username: string | null };

// viewer_context: the member's own profile (null until they make one), the vouching flag, and the unread notice count.
export type ViewerContextRow = { profile: Profile | null; vouching: boolean; unread: number };
