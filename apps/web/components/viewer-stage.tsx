"use client";

import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/view-models/use-reduced-motion";
import { useViewerGestures } from "@/view-models/use-viewer-gestures";

// The picture, and the touch on it (swipe, pinch, drag and double tap). The viewer gives it a new key for each photograph, so each starts at 1x.
export function ViewerStage({
  url,
  alt,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  onDoubleTap,
}: {
  url: string | null;
  alt: string;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  // A double tap on the picture: a like, where the screen gives one.
  onDoubleTap?: () => void;
}) {
  const reduced = useReducedMotion();
  const gestures = useViewerGestures({ hasPrevious, hasNext, onPrevious, onNext, onDoubleTap });
  return (
    <div className="flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden" {...gestures.handlers}>
      {url ? (
        <img
          src={url}
          alt={alt}
          draggable={false}
          style={{ transform: gestures.transform }}
          className={cn(
            "h-full w-full select-none object-contain",
            !gestures.touching && !reduced && "transition-transform duration-200 ease-out",
          )}
        />
      ) : (
        <p className="p-grid-4 text-base text-on-viewer-muted">{copy.photo.unavailable}</p>
      )}
    </div>
  );
}
