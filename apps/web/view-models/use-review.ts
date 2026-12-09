"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { buildPhotographCaption, type HeldPhoto } from "@ajinkyans/core";
import { useHeldPhotos } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { useDisplayUrlMap } from "./use-display-urls";

const noPhotos: HeldPhoto[] = [];

export function heldCaption(photo: HeldPhoto) {
  return buildPhotographCaption({
    captureOn: photo.capture_on,
    occasion: photo.occasion,
    house: photo.house,
    note: photo.occasion_note,
    tags: [],
    undatedLabel: copy.undated,
  });
}

export function heldAlt(photo: HeldPhoto) {
  const when = photo.capture_on ?? (photo.capture_year == null ? copy.undated : String(photo.capture_year));
  return copy.archive.alt(when);
}

export function useReview() {
  const client = useOptionalSupabase();
  const query = useHeldPhotos(client);
  const photos = query.data ?? noPhotos;
  const ids = useMemo(() => photos.map((photo) => photo.id), [photos]);
  const urls = useDisplayUrlMap(client, ids);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function post(id: string, path: "allow" | "delete", failed: string, succeeded: string) {
    if (!client) return;
    setBusyId(id);
    try {
      const { data } = await client.auth.getSession();
      const headers = data.session ? { authorization: `Bearer ${data.session.access_token}` } : undefined;
      const response = await fetch(`/api/v1/photos/${id}/${path}`, { method: "POST", headers });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? failed);
        return;
      }
      toast.success(succeeded);
      await query.refetch();
    } finally {
      setBusyId(null);
    }
  }

  return {
    client,
    photos,
    urls: urls.data ?? {},
    loading: query.isLoading,
    failed: query.error != null,
    busyId,
    allow: (id: string) => post(id, "allow", copy.review.allowFailed, copy.review.allowed),
    remove: (id: string) => post(id, "delete", copy.photo.removeFailed, copy.photo.removed),
  };
}
