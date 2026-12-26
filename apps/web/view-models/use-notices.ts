"use client";

import { useRouter } from "next/navigation";
import { useNotifications } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";
import { shownNotices, SHOWN_NOTICE_KINDS } from "@/lib/notice-kinds";
import { noticeLines } from "./notice-lines";

// The bell's list: only notice kinds the app can word are asked for, and any other kind is dropped again here, so the
// screen never words an unknown notice as another kind. One call brings the notices with the names of the members they
// name (a like's liker) and which photographs can still be opened, so a removed photograph's notice shows without a link.
export function useNotices(userId: string) {
  const client = useSupabase();
  const router = useRouter();
  const query = useNotifications(client, userId, SHOWN_NOTICE_KINDS);
  const rows = shownNotices(query.data ?? []);

  async function markRead(id: string) {
    await client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    await query.refetch();
    // The bell's count is in the header the server drew, and in every tab that is kept (lib/kept-tabs.ts).
    router.refresh();
  }

  return {
    loading: query.isLoading,
    rows: noticeLines(rows),
    markRead,
  };
}
