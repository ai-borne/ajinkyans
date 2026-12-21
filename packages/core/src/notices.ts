import type { NoticeRow } from "./database-screens";
import type { CoreClient } from "./queries";

// How many notices the bell's page shows at once. The database refuses a larger page (notices_page).
export const NOTICE_PAGE_SIZE = 50;

// The member's own notices, newest first, of only the kinds the app can word, each with its actor's name and whether its
// photograph can still be opened: the bell's whole page in one call. The database already gives each member only their own
// notices, and leaves out one from a member they blocked. Errors are thrown for the query to show.
export async function fetchNotices(client: CoreClient, kinds: readonly string[]): Promise<NoticeRow[]> {
  const { data, error } = await client.rpc("notices_page", { p_kinds: [...kinds], p_limit: NOTICE_PAGE_SIZE });
  if (error) throw error;
  return data ?? [];
}
