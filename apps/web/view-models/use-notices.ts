"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useNotifications } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";
import { devicePhotos } from "@/lib/device-photos";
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

  // Those that can no longer be opened are wiped from this device too.
  const gone = [...new Set(rows.flatMap(({ photo_id, photo_openable }) => (photo_id && photo_openable === false ? [photo_id] : [])))].join();
  useEffect(() => {
    for (const id of gone ? gone.split(",") : []) void devicePhotos().forget(id);
  }, [gone]);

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
