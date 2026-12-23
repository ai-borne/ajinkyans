"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { useSupabase } from "@/components/providers";
import { devicePhotos } from "@/lib/device-photos";
import { memberFetch } from "@/lib/member-fetch";
import { sessionHeaders as bearer } from "./session-headers";
import { useListsChanged } from "./use-lists-changed";

// After a removal the photograph's own page goes back to the Feed. In the viewer, onRemoved takes it out of the grid
// and the viewer instead, so the member stays where they were.
export function useDeletePhoto(photoId: string, onRemoved?: () => void) {
  const client = useSupabase();
  const router = useRouter();
  const listsChanged = useListsChanged();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const response = await memberFetch(`/api/v1/photos/${photoId}/delete`, {
        method: "POST",
        headers: await bearer(client),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.photo.removeFailed);
        return;
      }
      await devicePhotos().forget(photoId);
      toast.success(copy.photo.removed);
      listsChanged();
      if (onRemoved) {
        onRemoved();
        return;
      }
      router.push("/archive");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return { busy, remove };
}

export function useTagPhoto(photoId: string) {
  const client = useSupabase();
  const router = useRouter();
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const schoolNumbers = String(new FormData(form).get("schoolNumbers") ?? "");
    setBusy(true);
    try {
      const response = await memberFetch(`/api/v1/photos/${photoId}/tags`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(await bearer(client)) },
        body: JSON.stringify({ schoolNumbers }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.photo.tagFailed);
        return;
      }
      toast.success(copy.photo.tagSaved);
      form.reset();
      // The page and any photograph list read their tags again, so the new names show where the member is.
      router.refresh();
      await queries.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  return { busy, onSubmit };
}
