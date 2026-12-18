import { copy } from "@/content/copy";

// Shown on a photograph's page while it is held. It says who can see the photograph meanwhile.
export function PhotoReviewNote({ held, captainReview }: { held: boolean; captainReview: boolean }) {
  if (!held) return null;
  return (
    <div className="grid gap-grid-1 rounded-md border border-border bg-surface-raised p-grid-2">
      <p className="text-base font-medium text-text">{copy.archive.waitingForReview}</p>
      <p className="text-base text-text-muted">{copy.photo.waiting(captainReview)}</p>
    </div>
  );
}
