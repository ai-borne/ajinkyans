import { copy } from "@/content/copy";
import { Button } from "./ui/button";

// Remove as two steps, for an admin on Review and for a whole post in the viewer: Remove asks, then "Yes, remove it" or Cancel.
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
  if (!asking) {
    return (
      <Button type="button" variant="outline" disabled={busy} onClick={onAsk}>
        {label}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-grid-2">
      <p className="text-base text-text">{question}</p>
      <Button type="button" disabled={busy} onClick={onConfirm}>
        {copy.review.removeYes}
      </Button>
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        {copy.review.cancel}
      </Button>
    </div>
  );
}
