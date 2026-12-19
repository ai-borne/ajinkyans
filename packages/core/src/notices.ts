import type { NotificationRow } from "./database";
import type { CoreClient } from "./queries";

// How many notices the bell's page shows at once.
export const NOTICE_PAGE_SIZE = 50;

// The member's own notices, newest first, of only the kinds the app can word. The row rules already keep every member
// to their own notices; the user_id filter only lets the database use its index. Errors are thrown for the query to show.
export async function fetchNotices(client: CoreClient, userId: string, kinds: readonly string[]): Promise<NotificationRow[]> {
  const { data, error } = await client
    .from("notifications")
    .select("*")
    .eq("user_id", userId)
    .in("kind", [...kinds])
    .order("created_at", { ascending: false })
    .limit(NOTICE_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

// The number on the bell: unread notices of the kinds the app can word, counted without reading them. Any error counts
// as nothing, so the header never fails because of the bell.
export async function countUnreadNotices(client: CoreClient, userId: string, kinds: readonly string[]): Promise<number> {
  const { count, error } = await client
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("kind", [...kinds])
    .is("read_at", null);
  return error ? 0 : (count ?? 0);
}
