import type { DatabaseFunctions } from "./database-functions";
import type { ReportReason, ReportResolution, ShareKind } from "./constants";
import type { FamilyLinkTables } from "./database-family-links";
import type { PhotoLink } from "./photo-image";

export type ProfileStatus = "pending" | "vouched";
// Mirrors the profile_role enum. A retired value stays listed because the enum keeps it; a check stops any profile using it.
export const profileRoles = ["alumnus", "captain", "admin"] as const;
export type ProfileRole = (typeof profileRoles)[number];
export type JuniorHouse = "nehru" | "shivaji";
export type SeniorHouse = "karve" | "rana_pratap" | "tilak" | "shastri";
export type PhotoHouse = JuniorHouse | SeniorHouse | "savitribai_phule";
export type ModerationStatus = "pending" | "clear" | "quarantined" | "rejected";
export type Occasion =
  | "passing_out"
  | "republic_day"
  | "independence_day"
  | "sports"
  | "ncc"
  | "founders_day"
  | "reunion"
  | "mess"
  | "classroom"
  | "trek"
  | "other";

export type Profile = {
  id: string;
  username: string;
  school_number: string;
  joining_year: number | null;
  passout_year: number;
  junior_house: JuniorHouse | null;
  senior_house: SeniorHouse | null;
  girls_hostel: boolean;
  city: string | null;
  profession: string | null;
  status: ProfileStatus;
  role: ProfileRole;
  created_at: string;
  updated_at: string;
};

export type PhotoCard = {
  id: string;
  uploader_id: string;
  uploader_username: string;
  capture_year: number | null;
  capture_on: string | null;
  batch_year: number | null;
  house: PhotoHouse | null;
  occasion: Occasion | null;
  occasion_note: string | null;
  created_at: string;
  // Who is tagged: a member's name, or the school number itself while no member has it.
  tagged_usernames: string[];
  // When the photograph's row last changed, which is when its files last changed. It is null when it could not be read
  // (photo-versions.ts). The image address is versioned by it.
  updated_at?: string | null;
  // The master's size in pixels, added with updated_at. Both are null when not known (older photographs, or a failed read).
  width?: number | null;
  height?: number | null;
  // True while the photograph is held for review, so only its uploader and the admins can see it.
  // Added with updated_at, and null when it could not be read.
  held?: boolean | null;
  // The photograph's likes, from the same call that listed it (feed_photos). Absent on cards that cannot be liked, such as
  // the family views'. A screen shows a count only when it is a number.
  like_count?: number | null;
  liked_by_me?: boolean | null;
  // The server's proof that this member may load the photograph's small copies, on cards that came through the app's own server.
  link?: PhotoLink | null;
};

export type HeldPhoto = {
  id: string;
  uploader_id: string;
  uploader_username: string;
  capture_year: number | null;
  capture_on: string | null;
  batch_year: number | null;
  house: PhotoHouse | null;
  occasion: Occasion | null;
  occasion_note: string | null;
  moderation_status: ModerationStatus;
  created_at: string;
  // When the files last changed and the master's size, as on PhotoCard. The review list asks for them in the same call.
  updated_at?: string | null;
  width?: number | null;
  height?: number | null;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  kind: string;
  photo_id: string | null;
  school_number: string | null;
  actor_id: string | null;
  read_at: string | null;
  email_status: string | null;
  created_at: string;
};

export type Database = {
  public: {
    // The family link tables (database-family-links.ts) are joined on at the end.
    Tables: {
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          username: string;
          school_number: string;
          joining_year?: number | null;
          passout_year: number;
          junior_house?: JuniorHouse | null;
          senior_house?: SeniorHouse | null;
          girls_hostel?: boolean;
          city?: string | null;
          profession?: string | null;
          status?: ProfileStatus;
          role?: ProfileRole;
        };
        Update: {
          username?: string;
          joining_year?: number | null;
          passout_year?: number;
          junior_house?: JuniorHouse | null;
          senior_house?: SeniorHouse | null;
          girls_hostel?: boolean;
          city?: string | null;
          profession?: string | null;
        };
        Relationships: [];
      };
      photos: {
        Row: {
          id: string;
          uploader_id: string;
          display_key: string;
          master_key: string;
          thumb_key: string | null;
          // The master's size in pixels. Null for photographs saved before sizes were kept.
          width: number | null;
          height: number | null;
          capture_year: number | null;
          capture_on: string | null;
          decade: number | null;
          batch_year: number | null;
          house: PhotoHouse | null;
          occasion: Occasion | null;
          moderation_status: ModerationStatus;
          upload_key: string | null;
          deleted_at: string | null;
          deleted_by: string | null;
          created_at: string;
          // Moved by the database on every change to the row. A value a client sends is overwritten by the trigger.
          updated_at: string;
          // The post it is in, and its place there (Phase 8b).
          post_id: string | null;
          position: number;
        };
        Insert: {
          id: string;
          uploader_id: string;
          post_id?: string;
          position?: number;
          display_key: string;
          master_key: string;
          thumb_key?: string | null;
          width?: number | null;
          height?: number | null;
          upload_key?: string | null;
          capture_year?: number | null;
          capture_on?: string | null;
          batch_year?: number | null;
          house?: PhotoHouse | null;
          occasion?: Occasion | null;
          moderation_status?: ModerationStatus;
        };
        Update: {
          deleted_at?: string | null;
          deleted_by?: string | null;
          moderation_status?: ModerationStatus;
        };
        Relationships: [];
      };
      photo_tags: {
        Row: {
          id: string;
          photo_id: string;
          school_number: string;
          // Empty once the member who made the tag has deleted their account (Phase 14).
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          photo_id: string;
          school_number: string;
          created_by: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      notifications: {
        Row: NotificationRow;
        Insert: {
          user_id: string;
          kind: string;
          photo_id?: string | null;
          school_number?: string | null;
          actor_id?: string | null;
          email_status?: string | null;
        };
        Update: {
          read_at?: string | null;
        };
        Relationships: [];
      };
      photo_likes: {
        Row: { photo_id: string; profile_id: string; created_at: string };
        // Members write only the photograph; the database fills in who liked from the session.
        Insert: { photo_id: string };
        Update: Record<string, never>;
        Relationships: [];
      };
      photo_reports: {
        Row: {
          id: string;
          photo_id: string;
          reporter_id: string;
          reason: ReportReason;
          note: string | null;
          created_at: string;
          resolved_at: string | null;
          resolved_by: string | null;
          resolution: ReportResolution | null;
        };
        // Members write only these; the database fills in the reporter from the session. Only admins read reports.
        Insert: { photo_id: string; reason: ReportReason; note?: string | null };
        Update: Record<string, never>;
        Relationships: [];
      };
      photo_report_holds: {
        Row: { photo_id: string; held_at: string };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      member_blocks: {
        Row: { blocker_id: string; blocked_id: string; created_at: string };
        // Members write only whom they block; the database fills in the blocker from the session.
        Insert: { blocked_id: string };
        Update: Record<string, never>;
        Relationships: [];
      };
      vouches: {
        Row: {
          id: string;
          subject_id: string;
          // Empty once the member who vouched has deleted their account (Phase 14).
          vouched_by: string | null;
          school_number: string;
          ip_hash: string;
          created_at: string;
        };
        Insert: {
          subject_id: string;
          vouched_by: string;
          school_number: string;
          ip_hash: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
    } & FamilyLinkTables;
    Views: Record<string, never>;
    Functions: DatabaseFunctions;
    Enums: {
      profile_status: ProfileStatus;
      profile_role: ProfileRole;
      junior_house: JuniorHouse;
      senior_house: SeniorHouse;
      photo_house: PhotoHouse;
      occasion: Occasion;
      moderation_status: ModerationStatus;
      report_reason: ReportReason;
      share_kind: ShareKind;
    };
    CompositeTypes: Record<string, never>;
  };
};
