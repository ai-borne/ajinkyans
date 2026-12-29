"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { removableTagsQueryOptions, saysSessionEnded, saysSlowDown, type RemovableTag } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { deviceDiagnostics } from "@/lib/diagnostics";
import { memberFetch } from "@/lib/member-fetch";
import { taggedList } from "./photo-details";
import { sessionHeaders as bearer } from "./session-headers";
import { taggedPeople } from "./tagged-people";
import { useConfirm } from "./use-confirm";
import { useTagsChanged } from "./use-tags-changed";
import { useUntilReadAgain } from "./use-until-read-again";

// An answer that is not JSON (a block page in front of the site, say) does not say that the tag is gone, so it counts as a failure.
async function requestRemoval(client: ReturnType<typeof useSupabase>, photoId: string, tagId: string) {
  const response = await memberFetch(`/api/v1/photos/${photoId}/tags`, {
    method: "DELETE",
    headers: { "content-type": "application/json", ...(await bearer(client)) },
    body: JSON.stringify({ tagId }),
  });
  const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  return { ok: response.ok && payload.ok === true, error: payload.error };
}

/** Which tags this member may remove. Until that is known, and when it cannot be read, the tags show without a button. */
function useRemovable(client: ReturnType<typeof useSupabase>, photoId: string, anybody: boolean): readonly RemovableTag[] {
  const { data, error } = useQuery({ ...removableTagsQueryOptions(client, photoId), enabled: client != null && anybody });
  useEffect(() => {
    if (error && !saysSessionEnded(error) && !saysSlowDown(error)) deviceDiagnostics().report({ area: "tags", step: "removable", error });
  }, [error]);
  return data ?? [];
}

/**
 * Taking a tag off, with a question first. `listed` is who the photograph's own list says is tagged, and `tagged` the same with the numbers
 * just added. The focus goes to the question, back to the button when nothing was removed, and to the line of names when the tag is gone.
 */
export function useRemoveTag(photoId: string, listed: readonly string[], tagged: readonly string[], onChanged?: () => void) {
  const client = useSupabase();
  const changed = useTagsChanged(onChanged);
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [gone, addGone] = useUntilReadAgain<RemovableTag>(JSON.stringify([photoId, ...listed]));
  const people = taggedPeople(tagged, useRemovable(client, photoId, tagged.length > 0), gone);
  const asking = people.removable.find(({ id }) => id === confirm.target) ?? null;

  const line = useRef<HTMLParagraphElement>(null);
  const backTo = useRef<string | null>(null);
  const [removals, setRemovals] = useState(0);
  useEffect(() => {
    if (removals > 0) line.current?.focus();
  }, [removals]);
  const buttonRef = (id: string) => (button: HTMLButtonElement | null) => {
    if (!button || backTo.current !== id) return;
    backTo.current = null;
    button.focus();
  };
  function leaveQuestion(id: string) {
    backTo.current = id;
    confirm.clear();
  }

  async function remove(tag: RemovableTag) {
    setBusy(true);
    try {
      const answer = await requestRemoval(client, photoId, tag.id).catch((error: unknown) => {
        // What the server refused is reported there, where the reason is known.
        deviceDiagnostics().report({ area: "tags", step: "remove", error });
        return null;
      });
      if (!answer?.ok) {
        toast.error(answer?.error ?? copy.photo.tagRemoveFailed);
        leaveQuestion(tag.id);
        return;
      }
      toast.success(copy.photo.tagRemoved);
      addGone([tag]);
      confirm.clear();
      setRemovals((count) => count + 1);
      await changed();
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    line,
    // The tag that is asked about still stands among the names: it is there until the answer.
    others: taggedList(asking ? [...people.others, asking.name] : people.others),
    removable: people.removable.filter((tag) => tag !== asking).map((tag) => ({ ...tag, ref: buttonRef(tag.id), onAsk: () => confirm.ask(tag.id) })),
    question: asking && {
      words: asking.own ? copy.photo.removeOwnTagAsk : copy.photo.removeTagAsk(asking.name),
      onConfirm: () => void remove(asking),
      onCancel: () => leaveQuestion(asking.id),
    },
  };
}
