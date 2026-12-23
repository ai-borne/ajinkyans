"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { buildPhotographCaption, fetchReportHolds, type HeldPhoto } from "@ajinkyans/core";
import { useHeldPhotos, type CoreClient } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { devicePhotos } from "@/lib/device-photos";
import { memberFetch } from "@/lib/member-fetch";
import { photoDate } from "@/lib/photo-dates";
import { memberImages } from "./photo-images";
import { sessionHeaders } from "./session-headers";
import { useConfirm } from "./use-confirm";

const noPhotos: HeldPhoto[] = [];
const noHolds = new Set<string>();

export function heldCaption(photo: HeldPhoto) {
  return buildPhotographCaption({
    captureOn: photoDate({ captureOn: photo.capture_on, captureYear: photo.capture_year }),
    occasion: photo.occasion,
    house: photo.house,
    note: photo.occasion_note,
    tags: [],
    undatedLabel: copy.dates.undated,
  });
}

async function readHolds(client: CoreClient): Promise<Set<string>> {
  const answer = await fetchReportHolds(client);
  return answer.ok ? answer.photoIds : noHolds;
}

/**
 * Review's Held part, for admins: every held photograph, those held by reports marked (they are decided under
 * Reports, so their reports close too), Allow, and Remove once confirmed. The routes check the admin again. After a
 * decision every list is read again, the Feed's and Reports' included.
 */
export function useReview() {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const query = useHeldPhotos(client);
  const holds = useQuery({ queryKey: ["report-holds"], queryFn: () => readHolds(client as CoreClient), enabled: client != null });
  const photos = query.data ?? noPhotos;
  const [busyId, setBusyId] = useState<string | null>(null);
  const confirm = useConfirm();
  const heldIds = holds.data ?? noHolds;

  async function post(id: string, path: "allow" | "delete", failed: string, succeeded: string) {
    if (!client) return;
    setBusyId(id);
    try {
      const response = await memberFetch(`/api/v1/photos/${id}/${path}`, { method: "POST", headers: await sessionHeaders(client) });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? failed);
        return;
      }
      if (path === "delete") await devicePhotos().forget(id);
      toast.success(succeeded);
      await queries.invalidateQueries();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    if (confirm.target !== id) return;
    confirm.clear();
    await post(id, "delete", copy.photo.removeFailed, copy.photo.removed);
  }

  return {
    client,
    photos,
    imagesFor: memberImages,
    loading: query.isLoading,
    failed: query.error != null,
    busyId,
    heldByReports: (id: string) => heldIds.has(id),
    allow: (id: string) => post(id, "allow", copy.review.allowFailed, copy.review.allowed),
    confirmingRemove: confirm.target,
    askRemove: confirm.ask,
    cancelRemove: confirm.clear,
    remove,
  };
}
