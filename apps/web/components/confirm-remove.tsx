"use client";

import { copy } from "@/content/copy";
import { useFocusBack } from "@/view-models/use-focus-back";
import { Button } from "./ui/button";
import { TakenOver } from "./ui/taken-over";

// Remove as two steps, on Review and for a photograph or a whole post in the viewer: Remove asks, then "Yes, remove it" or Cancel.
// Removing cannot be taken back from the app, so it is never one tap.
export function ConfirmRemove({
  asking,
  busy,
  onAsk,
  onConfirm,
  onCancel,
  label = copy.photo.remove,
  question = copy.review.removeAsk,
}: {
  asking: boolean;
  busy: boolean;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  // What is being removed, in the first button's words and the question's.
  label?: string;
  question?: string;
}) {
  const back = useFocusBack(asking);
  if (!asking) {
    return (
      <Button ref={back} type="button" variant="outline" disabled={busy} onClick={onAsk}>
        {label}
      </Button>
    );
  }
  return <RemoveQuestion question={question} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />;
}

/** The question itself, with its two answers. It takes the focus. */
export function RemoveQuestion({ question, busy, onConfirm, onCancel }: { question: string; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-grid-2">
      <TakenOver>{question}</TakenOver>
      <Button type="button" disabled={busy} onClick={onConfirm}>
        {copy.review.removeYes}
      </Button>
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        {copy.review.cancel}
      </Button>
    </div>
  );
}
