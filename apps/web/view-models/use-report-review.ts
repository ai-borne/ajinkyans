"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchOpenReports, fetchReportedPhotos, resolvePhotoReports, type ReportedPhoto, type ReportSummary } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { devicePhotos } from "@/lib/device-photos";
import { memberImages } from "./photo-images";
import { photoAlt } from "./photograph-caption";
import { useConfirm } from "./use-confirm";

// One reported photograph as Review draws it, every word already chosen. There is no reporter in it to show.
export type ReportItem = {
  photoId: string;
  total: string;
  reasons: string[];
  notes: string[];
  held: boolean;
  // Null when the admin cannot see the photograph (removed, or its uploader blocked); its reports still show.
  image: string | null;
  alt: string;
};

const noItems: ReportItem[] = [];

function itemOf(summary: ReportSummary, photo: ReportedPhoto | undefined): ReportItem {
  return {
    photoId: summary.photoId,
    total: copy.review.total(summary.total),
    reasons: summary.reasons.map((entry) => copy.review.reasonCount(copy.report.reasons[entry.reason], entry.count)),
    notes: summary.notes,
    held: photo?.held === true,
    image: photo ? memberImages(photo).display : null,
    alt: photo ? photoAlt(photo) : copy.review.unavailable,
  };
}

async function readReports(client: CoreClient): Promise<ReportItem[]> {
  const answer = await fetchOpenReports(client);
  if (!answer.ok) throw new Error(answer.reason);
  const photos = await fetchReportedPhotos(client, answer.reports.map((report) => report.photoId));
  return answer.reports.map((report) => itemOf(report, photos.get(report.photoId)));
}

/**
 * Review's Reports part, for admins: each photograph with open reports, its reasons counted and its notes, Keep (which
 * releases it if reports held it) and Remove once confirmed. Both go through the database's admin-only function, which
 * closes every open report on the photograph. After a decision every list is read again.
 */
export function useReportReview() {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["open-reports"], queryFn: () => readReports(client as CoreClient), enabled: client != null });
  const [busyId, setBusyId] = useState<string | null>(null);
  const confirm = useConfirm();

  async function decide(photoId: string, decision: "keep" | "remove", succeeded: string, failed: string) {
    if (!client) return;
    setBusyId(photoId);
    try {
      const answer = await resolvePhotoReports(client, photoId, decision);
      if (!answer.ok) {
        toast.error(failed);
        return;
      }
      if (decision === "remove") await devicePhotos().forget(photoId);
      toast.success(succeeded);
      await queries.invalidateQueries();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(photoId: string) {
    if (confirm.target !== photoId) return;
    confirm.clear();
    await decide(photoId, "remove", copy.photo.removed, copy.photo.removeFailed);
  }

  return {
    client,
    loading: query.isLoading,
    failed: query.isError,
    items: query.data ?? noItems,
    busyId,
    keep: (photoId: string) => decide(photoId, "keep", copy.review.kept, copy.review.keepFailed),
    confirmingRemove: confirm.target,
    askRemove: confirm.ask,
    cancelRemove: confirm.clear,
    remove,
  };
}
