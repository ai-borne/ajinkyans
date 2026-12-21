// Least privilege on the five oldest tables (20261220180000_base_table_rights.sql): the audit, as data. Every right a role
// keeps is listed here with the app flow that needs it; anything not listed is taken away. The tests build the rights the
// database must show from this one list, so the migration, its rollback and its checks are all held to it.
//
// What is NOT here needs no right, and why:
// - Functions that run as their owner (security definer: vouch_for, promote_founder, remove_photo, resolve_photo_report,
//   upload_burst_count, photo_like_summary, the tag-email trio, the family-link functions, every notify trigger) use the
//   owner's rights, not the caller's.
// - Row rules and triggers on these tables do not need the caller to hold rights on the columns they read from the same
//   row; a rule's sub-select on another table does (photo_tags, photo_likes and photo_reports read photos), and is listed.
// - Foreign keys are checked as the referenced table's owner.
//   Their on-delete actions (Phase 14: cascade or empty the pointer when an account goes) run as the owner too, so
//   account deletion needs no right here; only Supabase's sign-in service deletes an auth user.
// - glance_guesses.id is an identity column: Postgres takes its next number without checking rights on the sequence.

export const BASE_TABLES = ["profiles", "vouches", "photos", "photo_tags", "notifications"] as const;
export type BaseTable = (typeof BASE_TABLES)[number];
export const GLANCE_SEQUENCE = "glance_guesses_id_seq";
export const API_ROLES = ["anon", "authenticated", "service_role"] as const;
export type ApiRole = (typeof API_ROLES)[number];

// Every column, as the live tables have them.
export const COLUMNS: Record<BaseTable, readonly string[]> = {
  profiles: [
    "id", "username", "school_number", "joining_year", "passout_year", "junior_house", "senior_house", "girls_hostel",
    "city", "profession", "status", "role", "created_at", "updated_at",
  ],
  vouches: ["id", "subject_id", "vouched_by", "school_number", "ip_hash", "created_at"],
  photos: [
    "id", "uploader_id", "display_key", "master_key", "capture_year", "decade", "batch_year", "house", "occasion",
    "occasion_note", "deleted_at", "deleted_by", "created_at", "capture_on", "moderation_status", "upload_key", "thumb_key",
    "width", "height", "updated_at",
  ],
  photo_tags: ["id", "photo_id", "school_number", "created_by", "created_at"],
  notifications: ["id", "user_id", "kind", "photo_id", "school_number", "actor_id", "read_at", "email_status", "created_at"],
};

export type ColumnRights = { select?: readonly string[]; insert?: readonly string[]; update?: readonly string[] };
type Needed = Partial<Record<ApiRole, ColumnRights>>;

// The columns a profile is made with (onboarding) and the ones a member may change on their own (profile form).
const PROFILE_MADE_WITH = COLUMNS.profiles.filter((column) => column !== "created_at" && column !== "updated_at");
const PROFILE_CHANGES = [
  "username", "joining_year", "passout_year", "junior_house", "senior_house", "girls_hostel", "city", "profession",
] as const;
// What the upload route writes for a new photograph.
const PHOTO_MADE_WITH = [
  "id", "uploader_id", "display_key", "master_key", "thumb_key", "width", "height", "upload_key", "capture_year",
  "capture_on", "batch_year", "house", "occasion", "occasion_note", "moderation_status",
] as const;

export const NEEDED_RIGHTS: Record<BaseTable, Needed> = {
  // Members: the viewer, the vouch queue and the settings page read whole rows (select *); onboarding makes the row and
  // the profile form changes it. The server reads no profile directly.
  profiles: {
    authenticated: { select: COLUMNS.profiles, insert: PROFILE_MADE_WITH, update: PROFILE_CHANGES },
  },
  // Vouching runs only through vouch_for, as the owner. Nobody reads or writes this table directly.
  vouches: {},
  photos: {
    // Members: the photo page reads whole rows (select *); upload saves a photograph and finds a retried one by its upload
    // key; an admin releases a held photograph. Removing is remove_photo's job, so members no longer change deleted_*.
    authenticated: { select: COLUMNS.photos, insert: PHOTO_MADE_WITH, update: ["moderation_status"] },
    // The server: marks a new photograph clear or held, finds a family link's picture, and the thumbnail backfill script
    // lists photographs and saves the copies it made.
    service_role: {
      select: [
        "id", "display_key", "master_key", "thumb_key", "width", "height", "created_at", "updated_at",
        "moderation_status", "deleted_at",
      ],
      update: ["moderation_status", "display_key", "thumb_key", "width", "height"],
    },
  },
  // Members: tagged names are read by photograph and school number, and upload and the tag route add tags.
  photo_tags: {
    authenticated: { select: ["photo_id", "school_number"], insert: ["photo_id", "school_number", "created_by"] },
  },
  // Members: the bell reads whole rows (select *) and counts unread ones, and a notice is marked read.
  notifications: {
    authenticated: { select: COLUMNS.notifications, update: ["read_at"] },
  },
};

// Postgres writes a column's rights in this order: a add (insert), r read (select), w change (update).
const LETTERS: readonly [keyof ColumnRights, string][] = [
  ["insert", "a"],
  ["select", "r"],
  ["update", "w"],
];

/**
 * The rights a table must show once only the needed ones remain, written the way tableRightsSql reads them: the
 * table-wide rights of everyone but the owner, then " | ", then each column's rights by column name and role.
 */
export function expectedRights(table: BaseTable): string {
  const items: string[] = [];
  for (const column of [...COLUMNS[table]].sort()) {
    for (const role of [...API_ROLES].sort()) {
      const rights = NEEDED_RIGHTS[table][role];
      const letters = LETTERS.filter(([kind]) => rights?.[kind]?.includes(column)).map(([, letter]) => letter).join("");
      if (letters) items.push(`${column} ${role}=${letters}`);
    }
  }
  // Nobody but the owner keeps a table-wide right, so the part before " | " is empty.
  return ` | ${items.join(" ")}`;
}
