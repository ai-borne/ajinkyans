import type { SignInProvider } from "./constants";
import type { HeldPhoto, Occasion, PhotoHouse } from "./database";
import type { ShareHeaderRow } from "./database-family-links";
import type { BlockedRow, FeedRow, NoticeRow, PostRow, SharedPostRow, ViewerContextRow } from "./database-screens";

export type DatabaseFunctions = {
  // Phase 8b: a page of posts, newest first, or one post with all its photographs. Members only, as the caller.
  feed_posts: {
    Args: {
      p_batch?: number | null;
      p_decade?: number | null;
      p_house?: PhotoHouse | null;
      p_occasion?: Occasion | null;
      p_school_number?: string | null;
      p_cursor_created_at?: string | null;
      p_cursor_id?: string | null;
      p_limit?: number;
      // Only that member's posts (Me asks for the member's own), and only that post.
      p_uploader?: string | null;
      p_post_id?: string | null;
    };
    Returns: PostRow[];
  };
  // One photograph, for its own page. The lists read posts instead.
  feed_photos: {
    Args: { p_photo_id: string; p_limit: number };
    Returns: FeedRow[];
  };
  // The member's own post for one upload, made the first time its key is seen. Null when that post has been removed.
  join_post: {
    Args: {
      p_post_key: string;
      p_caption: string | null;
      p_batch_year: number | null;
      p_house: PhotoHouse | null;
      p_occasion: Occasion | null;
    };
    Returns: string | null;
  };
  // Removes a post and every photograph in it: the member's own, or any for an admin. Null when it removed nothing.
  remove_post: {
    Args: { p_post_id: string };
    Returns: string | null;
  };
  // Speed fix 2: the signed-in member's own profile, the vouching flag and the unread notices of these kinds, in one call.
  viewer_context: {
    Args: { p_kinds: string[] };
    Returns: ViewerContextRow[];
  };
  // The bell: the member's own notices of these kinds, newest first, each with its actor's name and whether its photograph opens.
  notices_page: {
    Args: { p_kinds: string[]; p_limit?: number };
    Returns: NoticeRow[];
  };
  // Settings' blocked list: the signed-in member's own blocks, newest first, paged by the last row's time and id.
  blocked_members: {
    Args: { p_before_created_at?: string | null; p_before_id?: string | null; p_limit?: number };
    Returns: BlockedRow[];
  };
  // Phase 12: anyone may call it, signed in or not. Two whole numbers, nothing about any one member.
  public_counts: {
    Args: Record<string, never>;
    Returns: { alumni: number; batches: number }[];
  };
  // Phase 14: the signed-in member's own account only (it takes nothing). Members only: not visitors, not the server.
  account_deletion_preview: {
    Args: Record<string, never>;
    Returns: { photographs: number; likes: number; links: number; last_admin: boolean }[];
  };
  // Phase 15b: the id of every photograph the signed-in member posted, removed and held ones too (it takes nothing).
  // Members only: not visitors, not the server. Account deletion builds the member's file keys from it.
  own_photo_ids: {
    Args: Record<string, never>;
    Returns: { id: string }[];
  };
  vouching_enabled: {
    Args: Record<string, never>;
    Returns: boolean;
  };
  remove_photo: {
    Args: { p_photo_id: string };
    Returns: string | null;
  };
  // Phase 20b: the tags of one photograph that the signed-in member may remove, by the names the lists show.
  removable_tags: {
    Args: { p_photo_id: string };
    Returns: { id: string; name: string; own: boolean }[];
  };
  // Removes one tag. Null when it removed nothing: not theirs to remove, gone already, or no such tag.
  remove_tag: {
    Args: { p_photo_id: string; p_tag_id: string };
    Returns: string | null;
  };
  // Service role only (Phase 19b): one member's vouch for another, after the route's own checks.
  vouch_by_server: {
    Args: { p_voucher: string; p_subject: string; p_ip_hash: string };
    Returns: undefined;
  };
  promote_founder: {
    Args: { target: string };
    Returns: undefined;
  };
  // Service role only: the tag emails of one photograph that are to be sent now, already marked and counted. Each is handed out once.
  claim_tag_emails: {
    Args: { p_photo_id: string };
    Returns: { notification_id: string; to_email: string; tagger_name: string }[];
  };
  // Service role only: the ones the email service did not take.
  tag_emails_failed: {
    Args: { p_ids: string[] };
    Returns: undefined;
  };
  // The signed-in member's own choices about notices outside the bell.
  my_notification_choices: {
    Args: Record<string, never>;
    Returns: { tag_email: boolean }[];
  };
  choose_notifications: {
    Args: { p_tag_email: boolean };
    Returns: undefined;
  };
  // Notes that the signed-in member is about to connect this sign-in in Settings (Phase 18a). It counts for SIGN_IN_LINK_MINUTES.
  ask_sign_in_link: {
    Args: { p_provider: SignInProvider };
    Returns: undefined;
  };
  // Notes that the signed-in member is deleting their account. No photograph is added to it for LEAVING_MINUTES.
  start_leaving: {
    Args: Record<string, never>;
    Returns: undefined;
  };
  // Service role only: which of these photographs, at most RECORD_LOOKUP_MAX, have no row at all.
  photos_without_record: {
    Args: { p_ids: string[] };
    Returns: { id: string }[];
  };
  // Which of these photographs, at most KEPT_PHOTOS_QUESTION.ids, the signed-in member may not see, for whatever reason. A page of READING_PACE.
  photos_not_shown: {
    Args: { p_ids: string[] };
    Returns: { id: string }[];
  };
  // Service role only: ends a member's sign-ins from before they signed out. True when none of them is left.
  end_sign_ins: {
    Args: { p_member: string; p_sign_in: string; p_given_at: string; p_left_at: string };
    Returns: boolean;
  };
  // Counts each try to add a photograph before it is stored, or refuses with DB_ERROR_CODES.uploadCheck, or DB_ERROR_CODES.leaving.
  claim_upload: {
    Args: { p_upload_key: string };
    Returns: undefined;
  };
  // Service role only: the member has shown that a person is there.
  upload_check_passed: {
    Args: { p_member: string };
    Returns: undefined;
  };
  // Service role only (Phase 19a): removed photographs whose files are due to be erased, and noting that they are gone.
  removed_photo_ids: {
    Args: { p_limit: number };
    Returns: { id: string }[];
  };
  note_photos_erased: {
    Args: { p_ids: string[] };
    Returns: undefined;
  };
  // Phase 19b: who waits to be confirmed, a page at a time.
  pending_members: {
    Args: { p_school_number?: string | null; p_cursor_created_at?: string | null; p_cursor_id?: string | null; p_limit?: number };
    Returns: { id: string; username: string; school_number: string; joining_year: number | null; passout_year: number; created_at: string }[];
  };
  // Service role only (Phase 19b): what was unusual in the last hour, in numbers alone.
  unusual_activity: {
    Args: Record<string, never>;
    Returns: { new_admins: number; most_removals: number; fast_readers: number }[];
  };
  // Service role only (Phase 19b): deletes lines of the admin record that are old enough, and says how many.
  forget_old_admin_actions: {
    Args: Record<string, never>;
    Returns: number;
  };
  upload_burst_count: {
    Args: Record<string, never>;
    Returns: number;
  };
  held_photos: {
    Args: Record<string, never>;
    Returns: HeldPhoto[];
  };
  resolve_photo_report: {
    Args: { p_photo_id: string; p_remove: boolean };
    Returns: number;
  };
  photo_like_summary: {
    Args: { p_photo_ids: string[] };
    Returns: { photo_id: string; like_count: number; liked_by_me: boolean }[];
  };
  // Service role only (Phases 10 and 11). Each takes a share link's token hash, never the token.
  shared_posts: {
    Args: {
      p_token_hash: string;
      p_cursor_created_at: string | null;
      p_cursor_id: string | null;
      p_limit: number;
      p_post_id: string | null;
    };
    Returns: SharedPostRow[];
  };
  share_link_header: {
    Args: { p_token_hash: string };
    Returns: ShareHeaderRow[];
  };
  share_link_shows: {
    Args: { p_token_hash: string; p_photo_id: string };
    Returns: boolean;
  };
};
