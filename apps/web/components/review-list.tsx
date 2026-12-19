"use client";

import { copy } from "@/content/copy";
import { photoAlt } from "@/view-models/photograph-caption";
import { heldCaption, useReview } from "@/view-models/use-review";
import { Button } from "./ui/button";

export function ReviewList() {
  const review = useReview();
  if (!review.client) return <p>{copy.archive.missingKeys}</p>;
  if (review.loading) return <p>{copy.review.loading}</p>;
  if (review.failed) return <p>{copy.review.failed}</p>;
  if (review.photos.length === 0) return <p>{copy.review.empty}</p>;
  return (
    <ul className="grid gap-6">
      {review.photos.map((photo) => (
        <li key={photo.id} className="grid gap-3 rounded-md bg-surface-sunken p-4">
          <img
            src={review.imagesFor(photo).display ?? undefined}
            alt={photoAlt(photo)}
            loading="lazy"
            decoding="async"
            className="max-h-80 w-full rounded-md bg-surface-sunken object-contain"
          />
          <p className="text-base text-text">{heldCaption(photo)}</p>
          <p className="text-small text-accent">{copy.review.held}</p>
          <div className="flex flex-wrap gap-3">
            <Button disabled={review.busyId === photo.id} type="button" onClick={() => void review.allow(photo.id)}>
              {copy.review.allow}
            </Button>
            <Button
              disabled={review.busyId === photo.id}
              variant="outline"
              type="button"
              onClick={() => void review.remove(photo.id)}
            >
              {copy.photo.remove}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
