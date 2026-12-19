import { copy } from "@/content/copy";
import { Button } from "./ui/button";

// Remove, for an admin on Review, as two steps: Remove asks, then "Yes, remove it" or Cancel. Removing cannot be
// taken back from the app, so it is never one tap.
export function ConfirmRemove({
  asking,
  busy,
  onAsk,
  onConfirm,
  onCancel,
}: {
  asking: boolean;
  busy: boolean;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!asking) {
    return (
      <Button type="button" variant="outline" disabled={busy} onClick={onAsk}>
        {copy.photo.remove}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-grid-2">
      <p className="text-base text-text">{copy.review.removeAsk}</p>
      <Button type="button" disabled={busy} onClick={onConfirm}>
        {copy.review.removeYes}
      </Button>
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        {copy.review.cancel}
      </Button>
    </div>
  );
}
