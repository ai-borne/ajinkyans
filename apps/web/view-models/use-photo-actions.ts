"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { TagResult } from "@ajinkyans/core";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { useSupabase } from "@/components/providers";
import { devicePhotos } from "@/lib/device-photos";
import { deviceDiagnostics } from "@/lib/diagnostics";
import { memberFetch } from "@/lib/member-fetch";
import { taggedList } from "./photo-details";
import { sessionHeaders as bearer } from "./session-headers";
import { useListsChanged } from "./use-lists-changed";

type Removal = {
  path: string;
  // The photographs that go, so the copies this device keeps go with them.
  photoIds: readonly string[];
  words: { removed: string; removeFailed: string };
  onRemoved?: () => void;
};

// After a removal the photograph's own page goes back to the Feed. In the viewer, onRemoved takes it out of the grid
// and the viewer instead, so the member stays where they were.
function useRemoval({ path, photoIds, words, onRemoved }: Removal) {
  const client = useSupabase();
  const router = useRouter();
  const listsChanged = useListsChanged();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const response = await memberFetch(path, { method: "POST", headers: await bearer(client) });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? words.removeFailed);
        return;
      }
      await Promise.all(photoIds.map((id) => devicePhotos().forget(id)));
      toast.success(words.removed);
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

export function useDeletePhoto(photoId: string, onRemoved?: () => void) {
  return useRemoval({ path: `/api/v1/photos/${photoId}/delete`, photoIds: [photoId], words: copy.photo, onRemoved });
}

/** A post this member may remove: how many photographs go with it, and the ones this device may hold copies of. */
export type RemovablePost = { id: string; count: number; photoIds: readonly string[]; onRemoved: () => void };

export function useDeletePost({ id, photoIds, onRemoved }: RemovablePost) {
  return useRemoval({ path: `/api/v1/posts/${id}/delete`, photoIds, words: copy.post, onRemoved });
}

// An answer that is not JSON (a block page in front of the site, say) names nothing saved, so it counts as a failure.
async function requestTags(client: ReturnType<typeof useSupabase>, photoId: string, schoolNumbers: string) {
  const response = await memberFetch(`/api/v1/photos/${photoId}/tags`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await bearer(client)) },
    body: JSON.stringify({ schoolNumbers }),
  });
  const payload = (await response.json().catch(() => ({}))) as Partial<TagResult> & { error?: string };
  return response.ok ? payload : { error: payload.error };
}

/**
 * Tagging, and who is tagged. A number that was just saved is in the list at once, as it was typed, until the photograph has been
 * read again: then the list is the photograph's own, with the member's name where somebody has the number. `onTagged` lets a list of
 * photographs ask for this one.
 */
export function useTagPhoto(photoId: string, tagged: readonly string[], onTagged?: () => void) {
  const client = useSupabase();
  const router = useRouter();
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const read = JSON.stringify([photoId, ...tagged]);
  const [added, setAdded] = useState<{ since: string; numbers: readonly string[] }>({ since: read, numbers: [] });
  const waiting = added.since === read ? added.numbers : [];

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const schoolNumbers = String(new FormData(form).get("schoolNumbers") ?? "");
    setBusy(true);
    try {
      // A request that never arrives is a failure too: it is said, and what was typed stays to send again.
      deviceDiagnostics().crumb("tagsSent");
      const answer = await requestTags(client, photoId, schoolNumbers).catch((error: unknown) => {
        // Numbers the server could not save are reported there, where the reason is known.
        deviceDiagnostics().report({ area: "tags", step: "request", error });
        return null;
      });
      if (!answer || !("saved" in answer) || !answer.saved) {
        toast.error(answer?.error ?? copy.photo.tagFailed);
        return;
      }
      toast.success(copy.photo.tagResult(answer.saved, answer.skipped ?? []));
      setAdded({ since: read, numbers: [...waiting, ...answer.saved] });
      form.reset();
      onTagged?.();
      // The page and any photograph list read their tags again, so the new names show where the member is.
      router.refresh();
      await queries.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  return { busy, onSubmit, tagged: taggedList([...tagged, ...waiting]) };
}
