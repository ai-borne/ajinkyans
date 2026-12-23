import { FAKE_KEYS } from "../lib/e2e-env.ts";
import { BLOCKED, FEED_PHOTOS, MEMBER, UNREAD, type FeedRow } from "./fake-data.ts";
import { answer, type FakeAnswer, type FakeRequest } from "./fake-http.ts";

// The fake database: the calls the member screens make when they open, answered from e2e/fake-data.ts. Anything else gets
// no answer here, and the backend turns that into a loud 501, so a later phase adds the call it needs.

const FEED_FILTERS_ANSWERED = ["p_batch", "p_uploader", "p_photo_id", "p_cursor_created_at", "p_cursor_id", "p_limit"];

function feedPage(args: Record<string, unknown>): FakeAnswer | null {
  if (Object.entries(args).some(([name, value]) => value !== null && !FEED_FILTERS_ANSWERED.includes(name))) return null;
  const { p_batch, p_uploader, p_photo_id, p_cursor_created_at: before, p_cursor_id: beforeId, p_limit } = args;
  const older = (row: FeedRow) =>
    typeof before !== "string" || row.created_at < before || (row.created_at === before && row.id < String(beforeId));
  const rows = FEED_PHOTOS.filter(
    (row) =>
      (p_batch === null || row.batch_year === p_batch) &&
      (p_uploader === null || row.uploader_id === p_uploader) &&
      (p_photo_id === null || row.id === p_photo_id) &&
      older(row),
  );
  return answer(200, rows.slice(0, Number(p_limit)));
}

export function fakeRest({ method, path, query, body, token }: FakeRequest, memberId: string | null): FakeAnswer | null {
  // Family links are read by the server's own client, never by a member's session.
  if (`${method} ${path}` === "GET /rest/v1/share_links") return token === FAKE_KEYS.service ? answer(200, []) : answer(403, { message: "denied" });
  // Anyone may ask these two, signed in or not.
  if (path === "/rest/v1/rpc/vouching_enabled") return answer(200, true);
  if (path === "/rest/v1/rpc/public_counts") return answer(200, [{ alumni: 0, batches: 0 }]);
  if (!memberId) return answer(401, { message: "Not signed in" });
  switch (`${method} ${path}`) {
    case "POST /rest/v1/rpc/viewer_context":
      return answer(200, [{ profile: MEMBER, vouching: true, unread: UNREAD }]);
    case "POST /rest/v1/rpc/feed_photos":
      return feedPage(body);
    case "POST /rest/v1/rpc/blocked_members":
      return answer(200, BLOCKED);
    case "GET /rest/v1/profiles":
      return query.get("id") === `eq.${memberId}` ? answer(200, [MEMBER]) : null;
    default:
      return null;
  }
}
