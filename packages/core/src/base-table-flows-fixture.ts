import { BASE_TABLES } from "./base-table-rights";
import { MY_PHOTO_COLUMNS } from "./my-photos";
import { glanceHash, hashFor, people, shots } from "./share-links-fixture";

// Every read and write the app makes on the five oldest tables (and what touches them on the way), written as the
// statement the API runs for it, as the role it runs as. supabase-js sends writes without asking for the row back, so a
// write here returns nothing either, unless the app asks for a column back. Each flow runs in one transaction that is
// rolled back, so no flow sees another's changes.
export type Actor = "ravi" | "mira" | "admin" | "pending" | "newcomer" | "service" | "anon";
export type Step = { as: Actor; sql: string; params?: unknown[]; rows?: number | "some"; changed?: number };
export type Flow = { name: string; steps: Step[] };

export const newcomerId = "00000000-0000-4000-8000-000000001099";
const uploadId = "00000000-0000-4000-8000-000000001098";
const uploadKey = "00000000-0000-4000-8000-000000001097";
const ipHash = "c".repeat(64);
const guess = "d".repeat(64);
const link = hashFor(77);
const all = (ids: string[]) => [ids];

export const MEMBER_FLOWS: Flow[] = [
  { name: "the viewer reads their own profile (select *)", steps: [{ as: "ravi", sql: `select * from public.profiles where id = $1`, params: [people.ravi], rows: 1 }] },
  { name: "a pending member reads their own profile", steps: [{ as: "pending", sql: `select * from public.profiles where id = $1`, params: [people.pending], rows: 1 }] },
  {
    name: "an admin lists pending profiles (select *)",
    steps: [{ as: "admin", sql: `select * from public.profiles where status = 'pending' and school_number = '5004' order by created_at desc limit 50`, rows: 1 }],
  },
  {
    name: "a newcomer makes their profile at onboarding",
    steps: [{
      as: "newcomer",
      sql: `insert into public.profiles (id, username, school_number, joining_year, passout_year, junior_house, senior_house, girls_hostel, city, profession, status, role)
            values ($1, 'Neha', '5099', 1999, 2006, null, null, false, 'Pune', null, 'pending', 'alumnus')`,
      params: [newcomerId],
      changed: 1,
    }],
  },
  {
    name: "a member changes their own profile",
    steps: [{
      as: "ravi",
      sql: `update public.profiles set username = 'Ravi K', joining_year = 1991, passout_year = 1998, junior_house = null, senior_house = null,
            girls_hostel = false, city = 'Nashik', profession = 'Teacher' where id = $1`,
      params: [people.ravi],
      changed: 1,
    }],
  },
  { name: "names of members by id", steps: [{ as: "ravi", sql: `select id, username from public.profiles where id = any($1)`, params: all([people.mira, people.admin]), rows: 2 }] },
  {
    name: "tagged names of a photograph",
    steps: [
      { as: "ravi", sql: `select photo_id, school_number from public.photo_tags where photo_id = any($1)`, params: all([shots.raviNew]), rows: 1 },
      { as: "ravi", sql: `select school_number, username from public.profiles where school_number = any($1)`, params: all(["5003"]), rows: 1 },
    ],
  },
  {
    name: "an upload: status, burst count, the photograph, a retry found by its key, its tags",
    steps: [
      { as: "ravi", sql: `select status from public.profiles where id = $1`, params: [people.ravi], rows: 1 },
      { as: "ravi", sql: `select public.upload_burst_count() as n`, rows: 1 },
      {
        as: "ravi",
        sql: `insert into public.photos (id, uploader_id, display_key, master_key, thumb_key, width, height, upload_key, capture_year, capture_on, batch_year, house, occasion, occasion_note, moderation_status)
              values ($1::uuid, $2, 'photos/' || $1::uuid::text || '/display.webp', 'photos/' || $1::uuid::text || '/master.webp', 'photos/' || $1::uuid::text || '/thumb.jpg',
                      640, 480, $3, 1997, '1997-06-01', 1998, null, null, null, 'pending')`,
        params: [uploadId, people.ravi, uploadKey],
        changed: 1,
      },
      { as: "ravi", sql: `select id, moderation_status from public.photos where uploader_id = $1 and upload_key = $2`, params: [people.ravi, uploadKey], rows: 1 },
      { as: "ravi", sql: `insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '5003', $2)`, params: [uploadId, people.ravi], changed: 1 },
    ],
  },
  {
    name: "a photograph's own page (select *) and its uploader's name",
    steps: [
      { as: "ravi", sql: `select * from public.photos where id = $1`, params: [shots.miraIn1998], rows: 1 },
      { as: "ravi", sql: `select username from public.profiles where id = $1`, params: [people.mira], rows: 1 },
    ],
  },
  { name: "the image route finds a photograph's files", steps: [{ as: "ravi", sql: `select display_key, thumb_key, master_key, updated_at from public.photos where id = $1`, params: [shots.raviOld], rows: 1 }] },
  {
    name: "photograph versions and sizes for the grid",
    steps: [{ as: "ravi", sql: `select id, updated_at, width, height, moderation_status from public.photos where id = any($1)`, params: all([shots.raviOld, shots.miraIn2004]), rows: 2 }],
  },
  { name: "notice links check a photograph can be opened", steps: [{ as: "mira", sql: `select id from public.photos where id = any($1)`, params: all([shots.raviNew]), rows: 1 }] },
  {
    name: "Me lists the member's own photographs",
    steps: [{
      as: "ravi",
      sql: `select ${MY_PHOTO_COLUMNS} from public.photos where uploader_id = $1 and deleted_at is null order by created_at desc, id desc limit 24`,
      params: [people.ravi],
      rows: 3,
    }],
  },
  { name: "the feed", steps: [{ as: "ravi", sql: `select id from public.feed_photos()`, rows: "some" }] },
  { name: "like counts", steps: [{ as: "ravi", sql: `select * from public.photo_like_summary($1)`, params: all([shots.miraIn1998]), rows: 1 }] },
  {
    name: "like, report and block (their rules read photographs)",
    steps: [
      { as: "ravi", sql: `insert into public.photo_likes (photo_id) values ($1) on conflict (photo_id, profile_id) do nothing`, params: [shots.miraIn1998], changed: 1 },
      { as: "ravi", sql: `insert into public.photo_reports (photo_id, reason, note) values ($1, 'other', null)`, params: [shots.miraIn2004], changed: 1 },
      { as: "ravi", sql: `insert into public.member_blocks (blocked_id) values ($1) on conflict (blocker_id, blocked_id) do nothing`, params: [people.leaver], changed: 1 },
    ],
  },
  {
    name: "the bell: notices (select *), the unread count, and marking one read",
    steps: [
      { as: "mira", sql: `select * from public.notifications where user_id = $1 and kind = any($2) order by created_at desc limit 50`, params: [people.mira, ["photo_tag"]], rows: 1 },
      { as: "mira", sql: `select count(*) from (select id from public.notifications where user_id = $1 and kind = any($2) and read_at is null) n`, params: [people.mira, ["photo_tag"]], rows: 1 },
      { as: "mira", sql: `update public.notifications set read_at = now() where id = (select id from public.notifications where user_id = $1 limit 1)`, params: [people.mira], changed: 1 },
    ],
  },
  { name: "vouching for a pending member", steps: [{ as: "ravi", sql: `select public.vouch_for($1, $2)`, params: [people.pending, ipHash], rows: 1 }] },
  {
    name: "an admin reviews and releases a held photograph",
    steps: [
      { as: "admin", sql: `select id from public.held_photos()`, rows: "some" },
      { as: "admin", sql: `select id, capture_on, capture_year, updated_at, moderation_status from public.photos where id = any($1)`, params: all([shots.raviHeld]), rows: 1 },
      { as: "admin", sql: `select role from public.profiles where id = $1`, params: [people.admin], rows: 1 },
      { as: "admin", sql: `update public.photos set moderation_status = 'clear' where id = $1 returning id`, params: [shots.raviHeld], rows: 1 },
    ],
  },
  { name: "an admin removes a photograph", steps: [{ as: "admin", sql: `select public.remove_photo($1) as id`, params: [shots.raviOld], rows: 1 }] },
  {
    name: "an admin resolves a report",
    steps: [
      { as: "ravi", sql: `insert into public.photo_reports (photo_id, reason, note) values ($1, 'privacy', null)`, params: [shots.miraIn1998], changed: 1 },
      { as: "admin", sql: `select public.resolve_photo_report($1, false) as n`, params: [shots.miraIn1998], rows: 1 },
    ],
  },
];

export const SERVER_FLOWS: Flow[] = [
  {
    name: "moderation marks a new photograph",
    steps: [{ as: "service", sql: `update public.photos set moderation_status = 'clear' where id = $1 and moderation_status = 'pending'`, params: [shots.miraPending], changed: 1 }],
  },
  {
    name: "a family link's picture is found",
    steps: [{
      as: "service",
      sql: `select display_key, thumb_key, master_key, updated_at from public.photos where id = $1 and moderation_status = 'clear' and deleted_at is null`,
      params: [shots.raviNew],
      rows: 1,
    }],
  },
  {
    name: "the thumbnail backfill lists photographs and saves what it made",
    steps: [
      { as: "service", sql: `select id, display_key, master_key, thumb_key, width, height from public.photos order by created_at asc, id asc limit 100 offset 0`, rows: 8 },
      {
        as: "service",
        sql: `update public.photos set thumb_key = 'photos/' || id::text || '/thumb.jpg', width = 800, height = 600, display_key = display_key where id = $1`,
        params: [shots.raviOld],
        changed: 1,
      },
    ],
  },
  { name: "the first member becomes admin", steps: [{ as: "service", sql: `select public.promote_founder($1)`, params: [people.pending], rows: 1 }] },
  {
    name: "tag emails: who to email, how many went today, and each outcome",
    steps: [
      { as: "service", sql: `select * from public.tag_email_candidates($1, $2)`, params: [shots.raviNew, people.ravi], rows: 1 },
      { as: "service", sql: `select public.tag_emails_sent_today($1) as n`, params: [people.ravi], rows: 1 },
      { as: "service", sql: `select public.complete_tag_email(c.notification_id, $2, 'sent') from public.tag_email_candidates($1, $2) c`, params: [shots.raviNew, people.ravi], rows: 1 },
    ],
  },
  {
    name: "a batch family link is made, listed, shown and revoked",
    steps: [
      // Ravi already holds one live batch link, made before Phase 11, so two are listed.
      { as: "service", sql: `insert into public.share_links (token_hash, created_by, kind, batch_year) values ($1, $2, 'batch', 1998) returning expires_at`, params: [link, people.ravi], rows: 1 },
      {
        as: "service",
        sql: `select id, kind, batch_year, created_at, expires_at from public.share_links where created_by = $1 and revoked_at is null and expires_at > now() order by created_at desc`,
        params: [people.ravi],
        rows: 2,
      },
      { as: "service", sql: `select * from public.share_link_header($1)`, params: [link], rows: 1 },
      { as: "service", sql: `select id from public.shared_photos($1)`, params: [link], rows: "some" },
      { as: "service", sql: `select public.share_link_shows($1, $2) as shows`, params: [link, shots.raviNew], rows: 1 },
      {
        as: "service",
        sql: `update public.share_links set revoked_at = now() where id = (select id from public.share_links where token_hash = $1) and revoked_at is null and created_by = $2 returning id`,
        params: [link, people.ravi],
        rows: 1,
      },
    ],
  },
  { name: "the whole-archive family link lists its photographs", steps: [{ as: "service", sql: `select id from public.glance_photos($1)`, params: [glanceHash], rows: "some" }] },
  {
    name: "family-link guesses are counted, trimmed and noted",
    steps: [
      { as: "service", sql: `select client_hash, created_at from public.glance_guesses where client_hash = $1 and created_at >= now() - interval '1 hour'`, params: [guess], rows: 0 },
      { as: "service", sql: `delete from public.glance_guesses where client_hash = $1 and created_at < now() - interval '1 hour'`, params: [guess], changed: 0 },
      { as: "service", sql: `insert into public.glance_guesses (client_hash) values ($1)`, params: [guess], changed: 1 },
    ],
  },
  { name: "a visitor learns whether vouching is on", steps: [{ as: "anon", sql: `select public.vouching_enabled() as on`, rows: 1 }] },
];

// What nobody's app flow does. Each must be refused for lack of a right (42501) once only the needed rights remain.
export const REFUSED: { as: Actor; sql: string }[] = [
  ...BASE_TABLES.flatMap((table) => [
    { as: "ravi" as const, sql: `delete from public.${table}` },
    { as: "ravi" as const, sql: `truncate public.${table}` },
    { as: "service" as const, sql: `truncate public.${table}` },
    { as: "anon" as const, sql: `select 1 from public.${table}` },
  ]),
  { as: "ravi", sql: `select * from public.vouches` },
  { as: "ravi", sql: `insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values ('${people.pending}', '${people.ravi}', '5004', '${ipHash}')` },
  { as: "ravi", sql: `update public.photos set deleted_at = now(), deleted_by = '${people.ravi}' where id = '${shots.raviOld}'` },
  { as: "ravi", sql: `update public.photos set uploader_id = '${people.mira}' where id = '${shots.raviOld}'` },
  { as: "ravi", sql: `select created_by from public.photo_tags` },
  { as: "ravi", sql: `insert into public.notifications (user_id, kind) values ('${people.mira}', 'photo_tag')` },
  { as: "ravi", sql: `update public.profiles set school_number = '5002' where id = '${people.ravi}'` },
  { as: "ravi", sql: `select nextval('public.glance_guesses_id_seq')` },
  { as: "anon", sql: `select nextval('public.glance_guesses_id_seq')` },
  { as: "service", sql: `select * from public.profiles` },
  { as: "service", sql: `select * from public.vouches` },
  { as: "service", sql: `select * from public.photo_tags` },
  { as: "service", sql: `select * from public.notifications` },
  { as: "service", sql: `delete from public.photos` },
  { as: "service", sql: `update public.photos set uploader_id = '${people.mira}'` },
  { as: "service", sql: `select nextval('public.glance_guesses_id_seq')` },
];
