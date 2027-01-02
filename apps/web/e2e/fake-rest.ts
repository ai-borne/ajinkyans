import { photoObjectKeys } from "@ajinkyans/core";
import { FAKE_KEYS } from "../lib/e2e-env.ts";
import { profileOf } from "./fake-accounts.ts";
import { BLOCKED, DELETION, JOINED, UNREAD } from "./fake-data.ts";
import { answer, type FakeAnswer, type FakeRequest } from "./fake-http.ts";
import { onePhoto } from "./fake-lookups.ts";
import { ALL_PHOTOS, FAMILY_PHOTO_IDS, FAMILY_POSTS, FEED_POSTS, inAList, isShown } from "./fake-posts.ts";
import { FAMILY_HASH, FAMILY_HEADER, HELD, NOTICES, PENDING, REPORTS } from "./fake-screens.ts";

// The fake database: the calls the member screens make when they open, answered from e2e/fake-data.ts and e2e/fake-posts.ts. Anything else gets
// no answer here, and the backend turns that into a loud 501, so a later phase adds the call it needs.

const FEED_FILTERS_ANSWERED = ["p_batch", "p_house", "p_uploader", "p_post_id", "p_cursor_created_at", "p_cursor_id", "p_limit"];

function feedPage(args: Record<string, unknown>): FakeAnswer | null {
  if (Object.entries(args).some(([name, value]) => value !== null && !FEED_FILTERS_ANSWERED.includes(name))) return null;
  const { p_batch, p_house, p_uploader, p_post_id: postId, p_cursor_created_at: before, p_cursor_id: beforeId, p_limit } = args;
  if (postId !== null) return answer(200, FEED_POSTS.filter(({ id }) => id === postId));
  const older = (row: { id: string; created_at: string }) =>
    typeof before !== "string" || row.created_at < before || (row.created_at === before && row.id < String(beforeId));
  const rows = FEED_POSTS.filter(
    (row) =>
      (p_batch === null || row.batch_year === p_batch) &&
      (p_house === null || row.house === p_house) &&
      (p_uploader === null || row.uploader_id === p_uploader) &&
      older(row),
  );
  return answer(200, rows.slice(0, Number(p_limit)).map(inAList));
}

// Only a photograph's own page still asks for one by itself.
function onePhotoCard({ p_photo_id: photoId, p_limit: _limit, ...others }: Record<string, unknown>): FakeAnswer | null {
  if (typeof photoId !== "string" || Object.values(others).some((value) => value !== null)) return null;
  return answer(200, ALL_PHOTOS.filter(({ id }) => id === photoId));
}

function familyPage({ p_post_id: postId, p_cursor_id: beforeId }: Record<string, unknown>): FakeAnswer {
  if (postId !== null) return answer(200, FAMILY_POSTS.filter(({ id }) => id === postId));
  return answer(200, beforeId === null ? FAMILY_POSTS.map(inAList) : []);
}

function filesOf(id: string) {
  const { display, thumb, master } = photoObjectKeys(id);
  return { display_key: display, thumb_key: thumb, master_key: master };
}

function photosById(request: FakeRequest): FakeAnswer {
  const one = onePhoto(request);
  const wanted = one ? [one] : (request.query.get("id")?.replace(/^in\.\(|\)$/g, "").split(",") ?? []);
  return answer(200, ALL_PHOTOS.filter((row) => wanted.includes(row.id)).map((row) => ({ ...row, ...filesOf(row.id) })));
}

// A like names a photograph and nothing else: whose like it is comes from the session, as the real table's rights have it.
// Nothing is kept, so every test starts from the same counts.
function likeAnswer(body: Record<string, unknown>): FakeAnswer {
  const own = Object.keys(body).join() === "photo_id" && ALL_PHOTOS.some(({ id }) => id === body.photo_id);
  return own ? answer(201, null) : answer(403, { message: "denied" });
}

// Saving school numbers, as the tag route asks for it: the ones already there are passed over, and only the new ones come back.
// Nothing is kept here either, so the photograph is read again without them.
const ALREADY_TAGGED = "1188";

function tagsAnswer(body: Record<string, unknown>, memberId: string): FakeAnswer {
  const rows = [body as unknown].flat() as { photo_id: string; school_number: string; created_by: string }[];
  const allowed = rows.every((row) => row.created_by === memberId && ALL_PHOTOS.some(({ id }) => id === row.photo_id));
  if (!allowed) return answer(403, { message: "denied" });
  return answer(201, rows.filter((row) => row.school_number !== ALREADY_TAGGED).map(({ school_number }) => ({ school_number })));
}

// Taking a tag off: whoever posted the photograph may, and here nobody else. Its tags have the photograph's number, one after another.
const tagIdOf = (photoId: string, index: number) => `${String(index + 1).padStart(8, "0")}${photoId.slice(8)}`;

function removableTags(photoId: unknown, memberId: string) {
  const photo = ALL_PHOTOS.find(({ id, uploader_id }) => id === photoId && uploader_id === memberId);
  return (photo?.tagged_usernames ?? []).map((name, index) => ({ id: tagIdOf(photo!.id, index), name, own: false }));
}

// Nothing is kept, so the photograph is read again with the tag. A test that needs it gone says so (tagging.ts, readAgainAs).
function removeTagAnswer({ p_photo_id: photoId, p_tag_id: tagId }: Record<string, unknown>, memberId: string): FakeAnswer {
  return answer(200, removableTags(photoId, memberId).find(({ id }) => id === tagId)?.id ?? null);
}

// What the server's own client asks after a tag: which emails go. Nobody here has an address.
const tagEmailAnswer = (call: string): FakeAnswer | null => (call === "POST /rest/v1/rpc/claim_tag_emails" ? answer(200, []) : null);

// Family links are read by the server's own client, never by a member's session.
const FAMILY_CALLS = ["GET /rest/v1/share_links", "POST /rest/v1/rpc/share_link_header", "POST /rest/v1/rpc/shared_posts", "POST /rest/v1/rpc/share_link_shows"];

function familyAnswer(call: string, request: FakeRequest): FakeAnswer | null {
  const { body } = request;
  const live = body.p_token_hash === FAMILY_HASH;
  switch (call) {
    case "GET /rest/v1/share_links":
      return answer(200, []);
    case "POST /rest/v1/rpc/share_link_header":
      return answer(200, live ? FAMILY_HEADER : []);
    case "POST /rest/v1/rpc/shared_posts":
      return live ? familyPage(body) : answer(200, []);
    case "POST /rest/v1/rpc/share_link_shows":
      return answer(200, live && FAMILY_PHOTO_IDS.includes(String(body.p_photo_id)));
    case "GET /rest/v1/photos":
      return photosById(request);
    default:
      return null;
  }
}

const ADMIN_ONLY = ["POST /rest/v1/rpc/held_photos", "GET /rest/v1/photo_reports", "GET /rest/v1/photo_report_holds"];

function adminAnswer(call: string): FakeAnswer {
  if (call === "POST /rest/v1/rpc/held_photos") return answer(200, HELD);
  return answer(200, call === "GET /rest/v1/photo_reports" ? REPORTS : []);
}

function profilesAnswer(query: URLSearchParams, memberId: string): FakeAnswer | null {
  const own = profileOf(memberId);
  return query.get("id") === `eq.${memberId}` ? answer(200, own ? [own] : []) : null;
}

// What the form in Settings may send, as the database allows it: never the school number, the role or the status.
const OWN_COLUMNS = ["username", "joining_year", "passout_year", "junior_house", "senior_house", "girls_hostel", "city", "profession"];

function profileSaved(query: URLSearchParams, body: Record<string, unknown>, memberId: string): FakeAnswer {
  const allowed = query.get("id") === `eq.${memberId}` && Object.keys(body).every((column) => OWN_COLUMNS.includes(column));
  return allowed ? answer(200, null) : answer(403, { message: "denied" });
}

export function fakeRest(request: FakeRequest, memberId: string | null): FakeAnswer | null {
  const { method, path, query, body, token } = request;
  const call = `${method} ${path}`;
  if (token === FAKE_KEYS.service) {
    const own = familyAnswer(call, request) ?? tagEmailAnswer(call);
    if (own) return own;
  }
  if (FAMILY_CALLS.includes(call)) return answer(403, { message: "denied" });
  // Anyone may ask these two, signed in or not.
  if (path === "/rest/v1/rpc/vouching_enabled") return answer(200, true);
  if (path === "/rest/v1/rpc/public_counts") return answer(200, [JOINED]);
  if (!memberId) return answer(401, { message: "Not signed in" });
  const profile = profileOf(memberId);
  if (ADMIN_ONLY.includes(call)) return profile?.role === "admin" ? adminAnswer(call) : answer(403, { message: "Admins only" });
  switch (call) {
    // Nothing is kept, so it is on again after a reload. A test that needs it off says so.
    case "POST /rest/v1/rpc/my_notification_choices":
      return answer(200, [{ tag_email: true }]);
    case "POST /rest/v1/rpc/choose_notifications":
      return typeof body.p_tag_email === "boolean" ? answer(200, null) : answer(400, { message: "no choice" });
    case "POST /rest/v1/rpc/viewer_context":
      return answer(200, [{ profile, vouching: true, unread: UNREAD }]);
    case "POST /rest/v1/rpc/feed_posts":
      return feedPage(body);
    case "POST /rest/v1/rpc/feed_photos":
      return onePhotoCard(body);
    case "POST /rest/v1/rpc/photos_not_shown":
      return answer(200, (body.p_ids as string[]).filter((id) => !isShown(id)).map((id) => ({ id })));
    case "POST /rest/v1/rpc/pending_members":
      return answer(200, PENDING);
    case "POST /rest/v1/rpc/blocked_members":
      return answer(200, BLOCKED);
    case "POST /rest/v1/rpc/ask_sign_in_link":
      return answer(200, null);
    case "POST /rest/v1/rpc/account_deletion_preview":
      return answer(200, [DELETION]);
    case "GET /rest/v1/profiles":
      return profilesAnswer(query, memberId);
    case "PATCH /rest/v1/profiles":
      return profileSaved(query, body, memberId);
    case "POST /rest/v1/photo_likes":
      return likeAnswer(body);
    case "DELETE /rest/v1/photo_likes":
      return answer(200, null);
    case "POST /rest/v1/photo_tags":
      return tagsAnswer(body, memberId);
    case "POST /rest/v1/rpc/removable_tags":
      return answer(200, removableTags(body.p_photo_id, memberId));
    case "POST /rest/v1/rpc/remove_tag":
      return removeTagAnswer(body, memberId);
    case "POST /rest/v1/photo_reports":
      return answer(201, null);
    case "POST /rest/v1/rpc/notices_page":
      return answer(200, NOTICES.filter(({ user_id }) => user_id === memberId));
    case "GET /rest/v1/photos":
      return photosById(request);
    default:
      return null;
  }
}
