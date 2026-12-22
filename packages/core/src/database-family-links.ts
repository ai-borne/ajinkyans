import type { ShareKind } from "./constants";
import type { PhotoCard } from "./database";

// The tables behind family links: wrong guesses at a family link (glance_guesses, named for the first kind of link,
// which is gone) and each member's share links (share_links, Phase 10). No member's session can read either; only the
// server's own client (the service role) does, and only ever by a token's hash.
export type ShareLinkRow = {
  id: string;
  token_hash: string;
  created_by: string;
  kind: ShareKind;
  photo_id: string | null;
  batch_year: number | null;
  created_at: string;
  // Phase 11: 72 hours after the link is made, set by the database. Expired behaves like revoked.
  expires_at: string;
  revoked_at: string | null;
};

export type ShareLinkInsert = {
  id: string;
  token_hash: string;
  created_by: string;
  kind: ShareKind;
  photo_id: string | null;
  batch_year: number | null;
};

// What share_link_header gives the family view: who shared, and what. Nothing else about the sharer.
export type ShareHeaderRow = {
  sharer_username: string;
  sharer_passout_year: number;
  kind: ShareKind;
  batch_year: number | null;
};

// What shared_photos gives for each photograph: the card without any id or school number of a member.
export type SharedPhotoCard = Pick<
  PhotoCard,
  | "id"
  | "uploader_username"
  | "capture_year"
  | "capture_on"
  | "decade"
  | "batch_year"
  | "house"
  | "occasion"
  | "occasion_note"
  | "created_at"
  | "tagged_usernames"
>;

export type FamilyLinkTables = {
  glance_guesses: {
    Row: { id: number; client_hash: string; created_at: string };
    Insert: { client_hash: string };
    Update: Record<string, never>;
    Relationships: [];
  };
  // Revoking is the only change: a link ends 72 hours after it is made (Phase 11), or when revoked, and is never deleted.
  share_links: {
    Row: ShareLinkRow;
    Insert: ShareLinkInsert;
    Update: { revoked_at: string };
    Relationships: [];
  };
};
