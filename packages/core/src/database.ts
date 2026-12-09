export type ProfileStatus = "pending" | "vouched";
export type ProfileRole = "alumnus" | "captain" | "admin";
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
  uploader_school_number: string;
  capture_year: number | null;
  capture_on: string | null;
  decade: number | null;
  batch_year: number | null;
  house: PhotoHouse | null;
  occasion: Occasion | null;
  occasion_note: string | null;
  created_at: string;
  tagged_usernames: string[];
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
          capture_year: number | null;
          capture_on: string | null;
          decade: number | null;
          batch_year: number | null;
          house: PhotoHouse | null;
          occasion: Occasion | null;
          occasion_note: string | null;
          moderation_status: ModerationStatus;
          deleted_at: string | null;
          deleted_by: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          uploader_id: string;
          display_key: string;
          master_key: string;
          capture_year?: number | null;
          capture_on?: string | null;
          batch_year?: number | null;
          house?: PhotoHouse | null;
          occasion?: Occasion | null;
          occasion_note?: string | null;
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
          created_by: string;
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
      vouches: {
        Row: {
          id: string;
          subject_id: string;
          vouched_by: string;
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
      batch_captains: {
        Row: {
          passout_year: number;
          profile_id: string;
          appointed_by: string;
          created_at: string;
        };
        Insert: {
          passout_year: number;
          profile_id: string;
          appointed_by: string;
        };
        Update: {
          profile_id?: string;
          appointed_by?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      search_photos: {
        Args: {
          p_batch?: number | null;
          p_decade?: number | null;
          p_house?: PhotoHouse | null;
          p_occasion?: Occasion | null;
          p_school_number?: string | null;
          p_cursor_capture_on?: string | null;
          p_cursor_created_at?: string | null;
          p_cursor_id?: string | null;
          p_limit?: number;
        };
        Returns: PhotoCard[];
      };
      vouching_enabled: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      vouch_for: {
        Args: { subject: string; ip_hash: string };
        Returns: undefined;
      };
      appoint_captain: {
        Args: { target: string; year: number };
        Returns: undefined;
      };
      promote_founder: {
        Args: { target: string };
        Returns: undefined;
      };
      tag_email_candidates: {
        Args: { p_photo_id: string };
        Returns: {
          notification_id: string;
          to_email: string;
          school_number: string;
          photo_id: string;
        }[];
      };
      tag_emails_sent_today: {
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
      complete_tag_email: {
        Args: { notification_id: string; status: string };
        Returns: undefined;
      };
    };
    Enums: {
      profile_status: ProfileStatus;
      profile_role: ProfileRole;
      junior_house: JuniorHouse;
      senior_house: SeniorHouse;
      photo_house: PhotoHouse;
      occasion: Occasion;
      moderation_status: ModerationStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
