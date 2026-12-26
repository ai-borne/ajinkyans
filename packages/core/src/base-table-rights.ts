// Least privilege on the five oldest tables (20261220180000_base_table_rights.sql) and on the two tables only the server
// side touches, app_flags and glance_guesses (20261221180000_privilege_tidy.sql): the audit, as data. Every right a role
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
// - app_flags is read only by vouching_enabled(), as its owner; the switches are flipped by hand in the SQL editor.

export const BASE_TABLES = ["profiles", "vouches", "photos", "photo_tags", "notifications"] as const;
export type BaseTable = (typeof BASE_TABLES)[number];
export const SERVER_ONLY_TABLES = ["app_flags", "glance_guesses"] as const;
export type ServerOnlyTable = (typeof SERVER_ONLY_TABLES)[number];
export const AUDITED_TABLES = [...BASE_TABLES, ...SERVER_ONLY_TABLES] as const;
export type AuditedTable = (typeof AUDITED_TABLES)[number];
export const GLANCE_SEQUENCE = "glance_guesses_id_seq";
export const API_ROLES = ["anon", "authenticated", "service_role"] as const;
export type ApiRole = (typeof API_ROLES)[number];

// Every column, as the live tables have them.
export const COLUMNS: Record<AuditedTable, readonly string[]> = {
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
  app_flags: ["key", "enabled"],
  glance_guesses: ["id", "client_hash", "created_at"],
};

export type ColumnRights = { select?: readonly string[]; insert?: readonly string[]; update?: readonly string[] };
// Removing rows has no per-column form, so it is the one table-wide right the audit may give.
type Rights = ColumnRights & { delete?: true };
type Needed = Partial<Record<ApiRole, Rights>>;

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

export const NEEDED_RIGHTS: Record<AuditedTable, Needed> = {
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
  // Nobody: vouching_enabled() reads the switches as the owner, for members and visitors alike.
  app_flags: {},
  // The server, for a family-link guess (apps/web/lib/family-entry.ts): reads a visitor's recent guesses, removes the
  // old ones and notes a new one. The id and the time are filled in by the database.
  glance_guesses: {
    service_role: { select: ["client_hash", "created_at"], insert: ["client_hash"], delete: true },
  },
};

// Postgres writes a column's rights in this order: a add (insert), r read (select), w change (update).
const LETTERS: readonly [keyof ColumnRights, string][] = [
  ["insert", "a"],
  ["select", "r"],
  ["update", "w"],
];

type Audit = { columns: Record<string, readonly string[]>; needed: Record<string, Needed> };
const AS_MIGRATED: Audit = { columns: COLUMNS, needed: NEEDED_RIGHTS };

// What a photograph has gained since: its post, and its place in it (Phase 8b, 20261224120000_posts.sql).
const POST_PLACE = ["post_id", "position"] as const;
const members = NEEDED_RIGHTS.photos.authenticated!;
const taggers = NEEDED_RIGHTS.photo_tags.authenticated!;
// What it has lost: its caption is its post's (20261224200000_remove_photo_captions.sql).
const asNow = (columns: readonly string[]) => [...columns.filter((column) => column !== "occasion_note"), ...POST_PLACE];
/** The same audit with everything later migrations changed, for the database as every migration so far leaves it. */
export const AUDIT_NOW = {
  columns: {
    ...COLUMNS,
    photos: asNow(COLUMNS.photos),
    posts: ["id", "uploader_id", "post_key", "caption", "batch_year", "house", "occasion", "created_at", "deleted_at", "deleted_by"],
  },
  needed: {
    ...NEEDED_RIGHTS,
    // Members: a photograph is saved with its post and place, and lists read both. The server needs neither.
    photos: {
      ...NEEDED_RIGHTS.photos,
      authenticated: { ...members, select: asNow(members.select!), insert: asNow(members.insert!) },
    },
    // Members: the tag route asks which numbers were saved, and the API hands back the tag's id with them, so it must be readable
    // (20261226180000_tag_id_readable.sql). Never who added a tag, or when.
    photo_tags: { authenticated: { ...taggers, select: ["id", ...taggers.select!] } },
    // Members: feed_posts reads these as the caller. Never the phone's key or who removed a post, and nobody writes a post
    // directly: join_post, remove_post and the two triggers do, as the owner. The server reads posts only through shared_posts.
    posts: {
      authenticated: { select: ["id", "uploader_id", "caption", "batch_year", "house", "occasion", "created_at", "deleted_at"] },
    },
  },
} as const satisfies Audit;
export const BASE_TABLES_NOW = [...BASE_TABLES, "posts"] as const;

/**
 * The rights a table must show once only the needed ones remain, written the way tableRightsSql reads them: the
 * table-wide rights of everyone but the owner, then " | ", then each column's rights by column name and role.
 */
export function expectedRights(table: string, audit: Audit = AS_MIGRATED): string {
  const items: string[] = [];
  for (const column of [...audit.columns[table]!].sort()) {
    for (const role of [...API_ROLES].sort()) {
      const rights = audit.needed[table]![role];
      const letters = LETTERS.filter(([kind]) => rights?.[kind]?.includes(column)).map(([, letter]) => letter).join("");
      if (letters) items.push(`${column} ${role}=${letters}`);
    }
  }
  // The only table-wide right anyone keeps is removing rows ("d"); for every other table the part before " | " is empty.
  const tableWide = [...API_ROLES].sort().filter((role) => audit.needed[table]![role]?.delete).map((role) => `${role}=d`);
  return `${tableWide.join(" ")} | ${items.join(" ")}`;
}
