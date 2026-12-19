import { countUnreadNotices } from "@ajinkyans/core";
import { createSupabaseServer } from "./http";
import { SHOWN_NOTICE_KINDS } from "./notice-kinds";

// The number on the bell counts only the notices the bell can show.
export async function unreadCount(userId: string): Promise<number> {
  const supabase = await createSupabaseServer();
  if (!supabase) return 0;
  return countUnreadNotices(supabase, userId, SHOWN_NOTICE_KINDS);
}
