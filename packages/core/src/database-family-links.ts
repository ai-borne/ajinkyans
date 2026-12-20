import type { ShareKind } from "./constants";
import type { PhotoCard } from "./database";

// The tables behind family links: the whole-archive link (archive_glance), wrong guesses at any family link
// (glance_guesses), and each member's share links (share_links, Phase 10). No member's session can read any of them; only
// the server's own client (the service role) does, and only ever by a token's hash.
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
  archive_glance: {
    // Read only since Phase 11: the link already sent lasts until expires_at, and no new one can be made.
    Row: { id: number; token_hash: string; created_by: string; rotated_at: string | null; expires_at: string };
    Insert: Record<string, never>;
    Update: Record<string, never>;
    Relationships: [];
  };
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
