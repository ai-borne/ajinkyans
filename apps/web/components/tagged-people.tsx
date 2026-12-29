"use client";

import { copy } from "@/content/copy";
import { useRemoveTag } from "@/view-models/use-remove-tag";
import { RemoveQuestion } from "./confirm-remove";
import { RemoveChip } from "./ui/remove-chip";

// Who is tagged, above the tag box: names, and beside them the tags this member may remove, each with its button. It stands in the tag
// box's form, so it is as wide as that and none of its buttons sends it.
export function TaggedPeople({ photoId, listed, tagged, onChanged }: { photoId: string; listed: readonly string[]; tagged: readonly string[]; onChanged?: () => void }) {
  const { others, removable, question, line, busy } = useRemoveTag(photoId, listed, tagged, onChanged);
  const nobody = others.length === 0 && removable.length === 0;
  return (
    <>
      <div className="flex w-full flex-wrap items-center gap-x-grid-1">
        <p ref={line} tabIndex={-1} className="text-base text-text focus-visible:outline-hidden">
          {nobody ? copy.photo.taggedNone : copy.photo.tagged(others)}
        </p>
        {removable.length > 0 ? (
          <ul className="flex min-w-0 flex-wrap items-center gap-x-grid-1">
            {removable.map(({ id, name, ref, onAsk }) => (
              <li key={id}>
                <RemoveChip ref={ref} word={name} label={copy.photo.removeTag(name)} disabled={busy} onClick={onAsk} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {question ? (
        <div className="w-full">
          <RemoveQuestion question={question.words} busy={busy} onConfirm={question.onConfirm} onCancel={question.onCancel} />
        </div>
      ) : null}
    </>
  );
}
