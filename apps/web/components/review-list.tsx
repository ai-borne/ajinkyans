"use client";

import { copy } from "@/content/copy";
import { heldAlt, heldCaption, useReview } from "@/view-models/use-review";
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
        <li key={photo.id} className="grid gap-3 rounded-md bg-cream-100 p-4">
          {review.urls[photo.id] ? (
            <img
              src={review.urls[photo.id]}
              alt={heldAlt(photo)}
              className="max-h-80 w-full rounded-md bg-cream-100 object-contain"
            />
          ) : (
            <div className="aspect-[4/3] animate-pulse rounded-md bg-cream-100" />
          )}
          <p className="text-sm text-ink-900">{heldCaption(photo)}</p>
          <p className="text-sm text-maroon-800">{copy.review.held}</p>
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
